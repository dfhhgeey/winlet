import './styles/main.css';
import { setLang, tr } from './core/i18n';
import {
  actionOpenTerminal,
  actionScreenshotFullscreen,
  addTimer,
  cancelScreenRecording,
  cancelTimer,
  clearAgentsHistory,
  clearClipboardHistory,
  clearShelfItems,
  copyShelfFileToClipboard,
  copyTextToClipboard,
  deleteClipboardItem,
  EMPTY_AGENTS_SNAPSHOT,
  EMPTY_INDICATORS,
  EMPTY_MEDIA,
  EMPTY_PHONE_STATUS,
  EMPTY_RECORDING,
  fetchLyrics,
  geminiCancelGeneration,
  geminiPickImages,
  geminiReadClipboardImage,
  geminiSendMessage,
  getActiveTimers,
  getAgentsState,
  getClipboardHistory,
  getConfig,
  getControlLiveMetrics,
  getControlSnapshot,
  getCurrencyRates,
  getDisksInfo,
  getMediaState,
  getNotesData,
  getPhoneStatus,
  getPillIndicators,
  getRecordingState,
  getShelfItems,
  getShortcuts,
  getSystemStats,
  getVolume,
  getWeather,
  hideChatWebviews,
  installOpencodePlugin,
  launchShortcut,
  listenAgentDecision,
  listenAgentsUpdated,
  listenAgentToast,
  listenAudioLevel,
  listenChatStatus,
  listenClipboardCopied,
  listenClipboardUpdated,
  listenColorPicked,
  listenConfigUpdated,
  listenCursorGaze,
  listenDisplayChanged,
  listenFileDragHover,
  listenForceCollapse,
  listenGeminiChunk,
  listenIndicatorsUpdate,
  listenLayoutFixed,
  listenMediaState,
  listenOcrResult,
  listenPhoneReceived,
  listenPhoneUpdated,
  listenQrResult,
  listenRecordingState,
  listenScreenshotToast,
  listenShelfAdded,
  listenShelfUpdated,
  listenShortcutsAdded,
  listenShortcutsUpdated,
  listenSystemStats,
  listenTimerFired,
  listenTimersUpdated,
  listenVolume,
  listenWeatherUpdate,
  listenWinNotification,
  mediaNext,
  mediaPlayPause,
  mediaPrev,
  mediaSeek,
  newChatWebview,
  navigateChatWebview,
  openChatInBrowser,
  openExternalTarget,
  openSettingsWindow,
  openWindowsSettings,
  pasteClipboardIntoChat,
  pasteClipboardItem,
  pasteTextToPreviousWindow,
  phoneClearItems,
  phoneCopyText,
  phoneOpenReceiveDir,
  phonePickAndShareFiles,
  phoneRemoveItem,
  phoneShareClipboard,
  phoneShareFromShelf,
  phoneShareText,
  pickAndAddShelfFiles,
  pickAndAddShortcut,
  pickCustomShortcutEntry,
  readSystemClipboardText,
  refreshWeather,
  reloadChatWebview,
  removeShelfItem,
  removeShortcut,
  reorderShortcuts,
  resolveAgentDecision,
  revealShelfFile,
  saveNotesData,
  searchWeatherCities,
  setAppSessionVolume,
  setMonitorBrightness,
  setShelfTabActive,
  setVolume,
  setWindowFocusable,
  showChatWebview,
  startPhoneServer,
  startIslandDrag,
  startScreenshotOverlay,
  startShelfDrag,
  startVoiceTyping,
  stopPhoneServer,
  stopScreenRecording,
  toggleAppSessionMute,
  toggleBluetoothRadio,
  toggleMute,
  togglePinClipboardItem,
  toggleWifiRadio,
  translateText,
  uninstallOpencodePlugin,
  updateChatConfig,
  updateClipboardConfig,
  updateTabsConfig,
  updateWeatherConfig,
  listenPowerTimerUpdated,
  widgetsCancelPowerTimer,
  widgetsCleanTempFiles,
  widgetsEmptyRecycleBin,
  widgetsGetCleanupStats,
  widgetsGetGpuStatus,
  widgetsGetLocalPorts,
  widgetsGetPowerTimer,
  widgetsGetTopProcesses,
  widgetsKillProcess,
  widgetsListAudioOutputs,
  widgetsSetAudioOutput,
  widgetsStartPowerTimer,
  widgetsGetCryptoRates,
  widgetsRunMacro,
  widgetsGetSteamHub,
} from './core/ipc';
import {
  buildSnowLayerMarkup,
  isWinterSeasonActive,
  updateGarlandSvgInPlace,
} from './core/seasonal';
import { normalizePillSkin, updateSkinTopSvgInPlace } from './core/skins';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  IslandController,
} from './core/state-machine';
import {
  CALENDAR_PROVIDER_ID,
  GEMINI_API_PROVIDER_ID,
  type AgentDecisionItem,
  type AgentsSnapshotPayload,
  AppConfig,
  AppShortcut,
  ChatRect,
  ClipboardEntry,
  DiskInfo,
  type GeminiImageAttachment,
  LyricsPayload,
  MediaStatePayload,
  NotesData,
  NotificationPayload,
  PillIndicatorsPayload,
  RecordingStatePayload,
  ShelfItem,
  SystemStatsPayload,
  TabId,
  TabWidgetInstance,
  TabWidgetKind,
  TimerEntry,
  VolumePayload,
  WeatherPayload,
} from './core/types';
import { renderAgentsTab } from './modules/agents';
import {
  buildGoogleCalendarViewUrl,
  DEFAULT_CALENDAR_URL,
  renderCalendarTab,
  type CalendarViewId,
} from './modules/calendar';
import {
  formatGeminiTranscript,
  renderChatTab,
  renderGeminiMessagesHtml,
  type ChatUiState,
} from './modules/chat';
import { renderClipboardTab, type ClipboardUiState } from './modules/clipboard';
import {
  createInitialControlUiState,
  patchControlLiveDom,
  renderControlTab,
  updateControlMasterVolumeDom,
  type ControlUiState,
} from './modules/control';
import {
  type ActionTileId,
  bindShortcutsDockInteractions,
  renderActionTiles,
  renderShortcutsDock,
} from './modules/launcher';
import {
  canResizeWidgetInGrid,
} from './modules/widgets/grid';
import {
  AmbientSoundEngine,
  createInitialExtraWidgetsRuntime,
  createInitialSystemWidgetsRuntime,
  formatBytesCompact,
  formatPillCurrencyBadge,
  formatPowerCountdown,
  generateRandomSecret,
  getBookmarksFromWidget,
  getHabitsFromWidget,
  getLocalTodayIso,
  getLocalYesterdayIso,
  getMacrosFromWidget,
  getTalliesFromWidget,
  getTodosFromWidget,
  patchMiniPlayerWidgets,
  patchQuickTimersWidgets,
  patchSingleWidgetCard,
  patchWeatherMiniWidgets,
  patchWidgetsLiveDom,
  widgetsContainKind,
  type AmbientTrackId,
  type ExtraWidgetsRuntime,
  type EyeBreakRuntimeState,
  type RandomPickerRuntimeState,
  type SystemWidgetsRuntime,
  type WidgetsRenderContext,
} from './modules/widgets';
import {
  computeCurrentPositionMs,
  findActiveLyricIndex,
  renderCompactPlayer,
  renderHomePlayer,
  updatePlayerTimelineDom,
  updateVolumeDom,
} from './modules/media';
import { extractCoverPalette, type CoverPalette } from './modules/media/color';
import {
  extractPlainPreview,
  getFilteredNotes,
  renderNotesTab,
  sanitizeNoteHtml,
  type NotesUiState,
} from './modules/notes';
import { renderPhoneTab, type PhoneUiState } from './modules/phone';
import { bindShelfDragOut, renderShelfTab } from './modules/shelf';
import {
  formatRecDuration,
  measureIdleWidth,
  renderIdlePill,
} from './modules/stats';
import {
  applyTextTransform,
  formatTextStatsLabel,
  renderTextToolsTab,
  SOURCE_LANGS,
  TARGET_LANGS,
  getLangShortLabel,
  type TextToolsStatus,
  type TextToolsUiState,
  type TextTransformId,
} from './modules/text-tools';
import { renderWeatherTab, type WeatherUiState } from './modules/weather';
import { icons } from './ui/icons';
import { renderNotificationContent } from './ui/notification';
import {
  getVisibleTabs,
  getWidgetsForTab,
  renderTabBody,
} from './ui/tabs';

async function bootstrap(): Promise<void> {
  // Глобальная защита от неперехваченных ошибок (чтобы сбой сети/IPC не ломал UI)
  window.addEventListener('error', (ev) => {
    console.warn('[win-island] unhandled error:', ev.message || ev.error);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    console.warn('[win-island] unhandled rejection:', ev.reason);
    ev.preventDefault();
  });

  const app = document.getElementById('app');
  if (!app) return;

  let config: AppConfig = await getConfig();
  setLang(config.language);
  const applyVisualConfig = (cfg: AppConfig): void => {
    document.documentElement.style.setProperty('--island-accent', cfg.accent_color || '#60a5fa');
    document.documentElement.dataset.theme = cfg.theme || 'obsidian';
  };
  applyVisualConfig(config);

  let latestStats: SystemStatsPayload = await getSystemStats();
  let latestMedia: MediaStatePayload = await getMediaState();
  let latestVolume: VolumePayload = await getVolume();
  let latestWeather: WeatherPayload | null = await getWeather();
  let latestClipboard: ClipboardEntry[] = await getClipboardHistory();
  let latestRecording: RecordingStatePayload = await getRecordingState().catch(() => EMPTY_RECORDING);
  let latestTimers: TimerEntry[] = await getActiveTimers().catch(() => []);
  let latestShelf: ShelfItem[] = await getShelfItems().catch(() => []);
  let latestNotes: NotesData = await getNotesData().catch(() => ({
    folders: [{ id: 'general', name: tr('Общее', 'General') }],
    notes: [],
  }));
  let latestShortcuts: AppShortcut[] = await getShortcuts();
  if (latestShortcuts.length === 0 && config.shortcuts.length > 0) {
    latestShortcuts = config.shortcuts;
  }

  let latestLyrics: LyricsPayload | null = null;
  let currentPalette: CoverPalette = await extractCoverPalette(
    latestMedia.track_key,
    latestMedia.thumbnail,
  );
  let lastTrackKey = latestMedia.track_key;
  let fileDragHover = false;
  let shelfDragHover = false;
  let progressTickerId: number | null = null;
  let citySearchTimer: number | null = null;
  let translateReqSeq = 0;
  let textStatusTimer: number | null = null;
  let chatFeedbackTimer: number | null = null;
  let latestIndicators: PillIndicatorsPayload = EMPTY_INDICATORS;
  let copiedBadgeActive = false;
  let copiedBadgeTimer: number | null = null;
  let prevMicAppsKey = '';
  let micAppLabel: string | null = null;
  let micAppTimer: number | null = null;
  let unreadWinNotifs = 0;
  let pillLyricLine: string | null = null;
  let pillLyricsTickerId: number | null = null;
  let winterActive = isWinterSeasonActive(config.seasonal_mode);
  let lastWinterActive: boolean | null = null;

  let notesSaveTimer: number | null = null;
  let latestDisks: DiskInfo[] = [];
  let lastDisksFetchedAt = 0;
  let lastTabsLayoutSig = JSON.stringify(config.tabs || {});
  let lastRenderedPlayerSig = '';
  let lastMediaCardSig = '';
  let controlTickerId: number | null = null;
  let controlLiveInFlight = false;
  const controlBrightnessTimers = new Map<string, number>();
  const controlAppVolTimers = new Map<string, number>();
  const controlUi: ControlUiState = createInitialControlUiState();

  // Состояние продуктивных виджетов этапа 2 (хранится в памяти или в widget.settings)
  const countdownEditingIds = new Set<string>();
  const eyeBreakStates = new Map<string, EyeBreakRuntimeState>();
  const randomResults = new Map<string, RandomPickerRuntimeState>();
  let eyeBreakIntervalId: number | null = null;

  // Состояние системных виджетов этапа 3 (обновляется лениво только при раскрытии)
  const systemWidgets: SystemWidgetsRuntime = createInitialSystemWidgetsRuntime();
  systemWidgets.powerStatus = await widgetsGetPowerTimer().catch(() => systemWidgets.powerStatus);
  let systemWidgetsTickerId: number | null = null;
  let systemWidgetsLiveInFlight = false;
  let systemWidgetsTickCounter = 0;
  let confirmKillTimer: number | null = null;

  // Состояние виджетов этапа 4 (валюта/крипта, генератор, макросы, эмбиент, Steam)
  const extraWidgets: ExtraWidgetsRuntime = createInitialExtraWidgetsRuntime();
  const ambientEngine = new AmbientSoundEngine();
  let lastCurrencyFetchedAt = 0;
  let pillCurrencyTimerId: number | null = null;
  const phoneUi: PhoneUiState = {
    status: EMPTY_PHONE_STATUS,
    busy: false,
    draftText: '',
  };
  let agentsSnap: AgentsSnapshotPayload = EMPTY_AGENTS_SNAPSHOT;

  const notesUi: NotesUiState = {
    activeFolderId: 'all',
    activeNoteId: latestNotes.notes[0]?.id ?? null,
    addingFolder: false,
    reminderMenuOpen: false,
    customMinutes: '10',
  };

  const weatherUi: WeatherUiState = {
    cityPickerOpen: false,
    searchQuery: '',
    searchResults: [],
    searching: false,
  };

  const clipboardUi: ClipboardUiState = {
    query: '',
  };

  const chatUi: ChatUiState = {
    activeProviderId:
      config.chat?.active_provider_id || config.chat?.providers?.[0]?.id || 'chatgpt',
    statuses: {},
    feedback: null,
    geminiMessages: [],
    geminiPendingImages: [],
    geminiDraft: '',
    geminiStreaming: false,
    geminiRequestId: null,
    geminiError: null,
    geminiModelMenuOpen: false,
  };

  // Состояние вкладки «Текст» живёт в памяти сессии (сохраняется при сворачивании, сбрасывается при перезапуске)
  const textToolsUi: TextToolsUiState = {
    text: '',
    undoStack: [],
    lastProgrammaticText: null,
    sourceLang: 'auto',
    targetLang: 'auto',
    openLangMenu: null,
    translating: false,
    status: null,
  };

  // Создаём SVG-слой формы (подложка + контур аудио-пульса + clipPath) и поверхностный DOM-контейнер
  app.innerHTML = `
    <svg class="island-svg" id="island-svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" aria-hidden="true">
      <defs>
        <clipPath id="island-clip">
          <path id="island-clip-path" d="" />
        </clipPath>
      </defs>
      <path id="island-bg-path" class="island-bg-path" d="" />
      <path id="island-pulse-path" class="island-pulse-path" d="" />
    </svg>

    <div class="island-viewport">
      <div class="island-surface" id="island-surface" data-state="idle">
        <div class="island-snow-layer" id="island-snow-layer" aria-hidden="true"></div>
        <div class="idle-view" id="idle-view"></div>
        <div class="compact-slot" id="compact-slot"></div>
        <div class="notif-slot" id="notif-slot"></div>

        <div class="expanded-view" id="expanded-view">
          <header class="tabs-bar">
            <nav class="tabs-list" id="tabs-list" role="tablist"></nav>
            <div class="tabs-bar-right">
              <div class="tabs-rec-group" id="tabs-rec-group" hidden>
                <button type="button" class="tabs-rec-stop-btn" id="btn-rec-stop-header" title="${tr('Остановить запись экрана и сохранить MP4', 'Stop screen recording and save MP4')}">
                  <span class="rec-live-dot"></span>
                  <span id="tabs-rec-timer">00:00</span>
                  <span class="tabs-rec-stop-sq"></span>
                </button>
                <button type="button" class="tabs-rec-cancel-btn" id="btn-rec-cancel-header" title="${tr('Отменить запись без сохранения', 'Cancel recording without saving')}">
                  ${icons.close(11)}
                </button>
              </div>
              <button type="button" class="tabs-bell-btn" id="btn-open-agents" title="${tr('ИИ-агенты (Antigravity и OpenCode)', 'AI Agents (Antigravity & OpenCode)')}">
                ${icons.bot(13)}
                <span class="agents-hdr-badge" id="agents-hdr-badge" hidden></span>
              </button>
              <button type="button" class="tabs-bell-btn" id="btn-open-settings" title="${tr('Настройки Win Island', 'Win Island Settings')}">
                ${icons.settings(13)}
              </button>
              <button type="button" class="tabs-bell-btn" id="btn-collapse-island" title="${tr('Свернуть остров', 'Collapse island')}" ${config.expand_mode === 'click' ? '' : 'hidden'}>
                ${icons.close(12)}
              </button>
              <div class="tabs-status-pill" id="tabs-clock">--:--</div>
            </div>
          </header>
          <main class="tab-content" id="tab-content"></main>
        </div>
      </div>
    </div>

    <svg class="island-garland-svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" aria-hidden="true">
      <g id="island-skin-top" class="island-skin-top"></g>
      <g id="island-garland" class="island-garland"></g>
    </svg>
  `;

  const bgPath = document.getElementById('island-bg-path') as unknown as SVGPathElement;
  const clipPath = document.getElementById('island-clip-path') as unknown as SVGPathElement;
  const pulsePath = document.getElementById('island-pulse-path') as unknown as SVGPathElement;
  const skinTopGroup = document.getElementById('island-skin-top') as unknown as SVGGElement;
  const garlandGroup = document.getElementById('island-garland') as unknown as SVGGElement;
  const snowLayer = document.getElementById('island-snow-layer') as HTMLElement;
  const surfaceEl = document.getElementById('island-surface') as HTMLElement;
  const idleView = document.getElementById('idle-view') as HTMLElement;
  const compactSlot = document.getElementById('compact-slot') as HTMLElement;
  const notifSlot = document.getElementById('notif-slot') as HTMLElement;
  const tabsList = document.getElementById('tabs-list') as HTMLElement;
  const tabContent = document.getElementById('tab-content') as HTMLElement;
  const tabsClock = document.getElementById('tabs-clock') as HTMLElement;
  const tabsRecGroup = document.getElementById('tabs-rec-group') as HTMLElement;
  const tabsRecTimer = document.getElementById('tabs-rec-timer') as HTMLElement;
  const recStopHeaderBtn = document.getElementById('btn-rec-stop-header');
  const recCancelHeaderBtn = document.getElementById('btn-rec-cancel-header');
  const openAgentsBtn = document.getElementById('btn-open-agents');
  const agentsHdrBadge = document.getElementById('agents-hdr-badge');
  const openSettingsBtn = document.getElementById('btn-open-settings');
  const collapseIslandBtn = document.getElementById('btn-collapse-island');

  const syncInteractionDataset = (cfg: AppConfig): void => {
    surfaceEl.dataset.expandMode = cfg.expand_mode === 'click' ? 'click' : 'hover';
    surfaceEl.dataset.floating = cfg.island_position?.floating ? '1' : '0';
    if (collapseIslandBtn) {
      collapseIslandBtn.hidden = cfg.expand_mode !== 'click';
    }
  };
  syncInteractionDataset(config);

  const formatTime = (): string => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  let currentTimeStr = formatTime();

  const renderTabsHeader = (activeTab: TabId): void => {
    const visibleTabs = getVisibleTabs(config.tabs);
    tabsList.innerHTML = visibleTabs
      .map(
        (tab) => `
        <button
          type="button"
          class="tab-btn ${tab.id === activeTab ? 'is-active' : ''}"
          data-tab-id="${tab.id}"
          role="tab"
          aria-selected="${tab.id === activeTab}"
        >
          ${tab.icon}
          <span>${tab.label}</span>
        </button>
      `,
      )
      .join('');
  };

  let controller: IslandController;

  const refreshIdlePill = (): void => {
    renderIdlePill(
      idleView,
      currentTimeStr,
      latestStats,
      config.pill,
      latestMedia,
      currentPalette.primary,
      latestWeather,
      latestRecording,
      latestTimers,
      latestIndicators,
      copiedBadgeActive,
      unreadWinNotifs,
      pillLyricLine,
      agentsSnap,
      normalizePillSkin(config.pill_skin),
      config.pill_skin_color || '',
      micAppLabel,
      formatPillCurrencyBadge(config.pill, extraWidgets.fxRates, extraWidgets.cryptoRates),
    );
    controller.setIdleWidth(measureIdleWidth(idleView));
  };

  const updateSkinTopForFrame = (x: number, y: number, width: number, radius: number): void => {
    const skin = normalizePillSkin(config.pill_skin);
    const skinColor = config.pill_skin_color || '';
    const showTop = skin !== 'none' && (!controller || controller.getState() === 'idle');
    updateSkinTopSvgInPlace(skinTopGroup, skin, x, y, width, radius, showTop, skinColor);
  };

  const updateGarlandForFrame = (x: number, y: number, width: number, radius: number): void => {
    updateGarlandSvgInPlace(garlandGroup, x, y, width, radius, winterActive);
  };

  const applySeasonalMode = (mode: string | undefined): void => {
    const nextWinter = isWinterSeasonActive(mode);
    if (lastWinterActive === nextWinter) {
      return;
    }
    lastWinterActive = nextWinter;
    winterActive = nextWinter;
    surfaceEl.classList.toggle('is-seasonal-winter', winterActive);
    if (winterActive) {
      if (!snowLayer.hasChildNodes()) {
        snowLayer.innerHTML = buildSnowLayerMarkup();
      }
      if (controller) {
        const g = controller.getCurrentGeometry();
        updateGarlandForFrame(g.x, g.y, g.width, g.radius);
      }
    } else {
      snowLayer.innerHTML = '';
      updateGarlandSvgInPlace(garlandGroup, 0, 0, 0, 0, false);
    }
  };

  const applyMusicPulseVisual = (level: number, beat: number): void => {
    if (!config.music_pulse || level <= 0.01) {
      pulsePath.style.opacity = '0';
      pulsePath.style.strokeWidth = '1px';
      pulsePath.style.filter = 'none';
      return;
    }
    const rgb = currentPalette.primary || '96, 165, 250';
    const intensity = Math.min(1, level * 0.78 + beat * 0.52);
    const strokeW = (1.1 + intensity * 1.9).toFixed(2);
    const opacity = (0.2 + intensity * 0.72).toFixed(2);
    const glowPx = (4 + intensity * 13).toFixed(1);
    pulsePath.style.stroke = `rgb(${rgb})`;
    pulsePath.style.strokeWidth = `${strokeW}px`;
    pulsePath.style.opacity = opacity;
    pulsePath.style.filter = `drop-shadow(0 0 ${glowPx}px rgba(${rgb}, 0.85))`;
  };

  const refreshRecordingUi = (): void => {
    tabsRecGroup.hidden = !latestRecording.recording;
    if (latestRecording.recording) {
      tabsRecTimer.textContent = formatRecDuration(latestRecording.elapsed_sec);
    }
    const tilesSlot = document.getElementById('home-tiles-slot');
    if (tilesSlot) {
      let allowed: ActionTileId[] | undefined;
      try {
        const raw = tilesSlot.dataset.wgTilesFilter;
        if (raw) {
          const parsed = JSON.parse(raw) as ActionTileId[];
          if (Array.isArray(parsed) && parsed.length > 0) allowed = parsed;
        }
      } catch {
        allowed = undefined;
      }
      tilesSlot.innerHTML = renderActionTiles(latestRecording, allowed);
    }
    refreshIdlePill();
  };

  const refreshHomePlayerSlot = (): void => {
    const slot = document.getElementById('home-player-slot');
    if (!slot) return;
    slot.innerHTML = renderHomePlayer(
      latestMedia,
      latestVolume,
      latestLyrics,
      currentPalette,
    );
    updatePlayerTimelineDom(latestMedia, latestLyrics);
  };

  const refreshHomeShortcutsSlot = (): void => {
    const slot = document.getElementById('home-shortcuts-slot');
    if (!slot) return;
    slot.innerHTML = renderShortcutsDock(latestShortcuts, fileDragHover);
  };

  const refreshShelfTabSlot = (): void => {
    const slot = document.getElementById('shelf-tab-slot');
    if (!slot) return;
    slot.innerHTML = renderShelfTab(latestShelf, shelfDragHover);
  };

  const refreshNotesTabSlot = (): void => {
    const slot = document.getElementById('notes-tab-slot');
    if (!slot) return;
    slot.innerHTML = renderNotesTab(latestNotes, notesUi, latestTimers);
  };

  const refreshControlTabSlot = (): void => {
    const slot = document.getElementById('control-tab-slot');
    if (!slot) return;
    slot.innerHTML = renderControlTab(controlUi, latestVolume);
  };

  const refreshPhoneTabSlot = (): void => {
    const slot = document.getElementById('phone-tab-slot');
    if (!slot) return;
    slot.innerHTML = renderPhoneTab(phoneUi);
  };

  const updateAgentsHeaderBtn = (): void => {
    if (!openAgentsBtn) return;
    const pendingCount = agentsSnap.pending_decisions.length;
    const isWorking = agentsSnap.active_agents.some(
      (a) => a.state === 'working' || a.state === 'thinking',
    );
    openAgentsBtn.classList.toggle('is-active', controller?.getActiveTab() === 'agents');
    openAgentsBtn.classList.toggle('is-agent-busy', isWorking && pendingCount === 0);
    openAgentsBtn.classList.toggle('is-agent-waiting', pendingCount > 0);
    if (agentsHdrBadge) {
      agentsHdrBadge.hidden = pendingCount === 0;
      if (pendingCount > 0) {
        agentsHdrBadge.textContent = String(pendingCount);
      }
    }
  };

  const refreshAgentsTabSlot = (): void => {
    const slot = document.getElementById('agents-tab-slot');
    if (!slot) return;
    slot.innerHTML = renderAgentsTab(agentsSnap);
  };

  const showAgentDecisionPrompt = (item: AgentDecisionItem): void => {
    const buttons =
      item.kind === 'choice' && item.options.length > 0
        ? [
            ...item.options.map((opt) => ({
              label: opt,
              variant: 'choice' as const,
              onClick: () => {
                void resolveAgentDecision(item.id, 'select', opt);
              },
            })),
            {
              label: tr('Отмена', 'Cancel'),
              variant: 'deny' as const,
              onClick: () => {
                void resolveAgentDecision(item.id, 'cancel');
              },
            },
          ]
        : [
            {
              label: tr('Разрешить', 'Allow'),
              variant: 'allow' as const,
              onClick: () => {
                void resolveAgentDecision(item.id, 'allow');
              },
            },
            {
              label: tr('Запретить', 'Deny'),
              variant: 'deny' as const,
              onClick: () => {
                void resolveAgentDecision(item.id, 'deny');
              },
            },
          ];

    controller.showNotification({
      id: item.id,
      title: item.title,
      subtitle: item.detail || tr(`${item.label} ждёт вашего решения`, `${item.label} is waiting for your decision`),
      buttons,
      sticky: true,
      durationMs: 120_000,
    });
  };

  const loadPhoneStatus = async (): Promise<void> => {
    try {
      phoneUi.status = await getPhoneStatus();
      if (controller.getState() === 'expanded' && controller.getActiveTab() === 'phone') {
        refreshPhoneTabSlot();
      }
    } catch (err) {
      console.error('Phone status error:', err);
    }
  };

  const isComposableTab = (tabId: TabId): boolean =>
    getWidgetsForTab(tabId, config.tabs) !== null;

  const activeTabHasKind = (kinds: string[]): boolean => {
    const widgets = getWidgetsForTab(controller.getActiveTab(), config.tabs);
    return widgets ? widgetsContainKind(widgets, kinds) : false;
  };

  let islandWidgetDrag: {
    cell: HTMLElement;
    grid: HTMLElement;
    tabId: TabId;
    startX: number;
    startY: number;
    dragging: boolean;
    initialOrder: string[];
  } | null = null;

  let islandWidgetResize: {
    cell: HTMLElement;
    handle: HTMLElement;
    grid: HTMLElement;
    tabId: TabId;
    widgetId: string;
    startCols: 1 | 2;
    startRows: number;
    curCols: 1 | 2;
    curRows: number;
    curValid: boolean;
    startY: number;
    gridRect: DOMRect;
    cellStartRect: DOMRect;
    hud: HTMLElement;
  } | null = null;

  const canSafelyRefreshActiveWidgets = (): boolean => {
    if (
      controller.getState() !== 'expanded' ||
      controlUi.draggingSlider ||
      islandWidgetDrag !== null ||
      islandWidgetResize !== null
    ) {
      return false;
    }
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && activeEl.classList.contains('widget-focus-input')) return false;
    return isComposableTab(controller.getActiveTab());
  };

  const loadControlSnapshot = async (showSpinner: boolean): Promise<void> => {
    if (showSpinner && !controlUi.snapshot) {
      controlUi.loading = true;
      controlUi.error = null;
      refreshControlTabSlot();
    }
    try {
      const needDisks = activeTabHasKind(['pc_monitor']) && Date.now() - lastDisksFetchedAt > 10000;
      const [snap, disks] = await Promise.all([
        getControlSnapshot(),
        needDisks ? getDisksInfo().catch(() => latestDisks) : Promise.resolve(latestDisks),
      ]);
      controlUi.loading = false;
      controlUi.error = null;
      if (snap) {
        controlUi.snapshot = snap;
      }
      if (needDisks) {
        latestDisks = disks;
        lastDisksFetchedAt = Date.now();
      }
    } catch (err) {
      controlUi.loading = false;
      controlUi.error = String(err);
    }
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'control') {
      refreshControlTabSlot();
    } else if (canSafelyRefreshActiveWidgets()) {
      patchWidgetsLiveDom(tabContent, {
        load: controlUi.snapshot?.load,
        sessions: controlUi.snapshot?.sessions,
        disks: latestDisks,
        skipMixerUpdate: controlUi.draggingSlider,
      });
    }
  };

  const pollControlLive = async (): Promise<void> => {
    if (controlLiveInFlight) return;
    const onControl = controller.getActiveTab() === 'control';
    const onWidgetMetrics = activeTabHasKind(['pc_monitor', 'volume_mixer']);
    if (controller.getState() !== 'expanded' || (!onControl && !onWidgetMetrics)) return;
    controlLiveInFlight = true;
    try {
      const needDisks = activeTabHasKind(['pc_monitor']) && Date.now() - lastDisksFetchedAt > 12000;
      const [live, disks] = await Promise.all([
        getControlLiveMetrics(),
        needDisks ? getDisksInfo().catch(() => latestDisks) : Promise.resolve(latestDisks),
      ]);
      if (needDisks) {
        latestDisks = disks;
        lastDisksFetchedAt = Date.now();
      }
      if (!live) return;
      if (controlUi.snapshot) {
        controlUi.snapshot.load = live.load;
        controlUi.snapshot.sessions = live.sessions;
        controlUi.snapshot.master_volume = live.master_volume;
      }
      if (controller.getState() === 'expanded' && controller.getActiveTab() === 'control') {
        patchControlLiveDom(live.load, live.sessions, controlUi.draggingSlider);
      } else if (canSafelyRefreshActiveWidgets()) {
        patchWidgetsLiveDom(tabContent, {
          load: live.load,
          sessions: live.sessions,
          disks: latestDisks,
          skipMixerUpdate: controlUi.draggingSlider,
        });
      }
    } catch (err) {
      console.error('Control live metrics error:', err);
    } finally {
      controlLiveInFlight = false;
    }
  };

  const syncControlTicker = (): void => {
    const shouldRun =
      controller.getState() === 'expanded' &&
      (controller.getActiveTab() === 'control' ||
        activeTabHasKind(['pc_monitor', 'volume_mixer']));
    if (shouldRun && controlTickerId === null) {
      controlTickerId = window.setInterval(() => {
        void pollControlLive();
      }, 1500);
    } else if (!shouldRun && controlTickerId !== null) {
      window.clearInterval(controlTickerId);
      controlTickerId = null;
      controlUi.draggingSlider = false;
    }
  };

  const scheduleNotesSave = (): void => {
    if (notesSaveTimer !== null) window.clearTimeout(notesSaveTimer);
    notesSaveTimer = window.setTimeout(() => {
      notesSaveTimer = null;
      void saveNotesData(latestNotes).catch((err) => console.error('Save notes error:', err));
    }, 350);
  };

  const saveNotesImmediately = (): void => {
    if (notesSaveTimer !== null) {
      window.clearTimeout(notesSaveTimer);
      notesSaveTimer = null;
    }
    void saveNotesData(latestNotes).catch((err) => console.error('Save notes error:', err));
  };

  const getActiveNote = () =>
    latestNotes.notes.find((n) => n.id === notesUi.activeNoteId) ??
    getFilteredNotes(latestNotes, notesUi.activeFolderId)[0] ??
    null;

  const createNewNote = (): void => {
    const targetFolder =
      notesUi.activeFolderId !== 'all' &&
      latestNotes.folders.some((f) => f.id === notesUi.activeFolderId)
        ? notesUi.activeFolderId
        : (latestNotes.folders[0]?.id ?? 'general');
    const id = `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = Math.floor(Date.now() / 1000);
    latestNotes.notes.unshift({
      id,
      folder_id: targetFolder,
      title: '',
      content_html: '',
      plain_preview: '',
      pinned: false,
      updated_at: now,
    });
    notesUi.activeNoteId = id;
    notesUi.reminderMenuOpen = false;
    saveNotesImmediately();
    refreshNotesTabSlot();
    window.setTimeout(() => {
      const titleInput = document.getElementById('note-title-input') as HTMLInputElement | null;
      titleInput?.focus();
    }, 20);
  };

  const refreshChatTabSlot = (): void => {
    const slot = document.getElementById('chat-tab-slot');
    if (!slot) return;
    slot.innerHTML = renderChatTab(config.chat, chatUi);
  };

  const refreshCalendarTabSlot = (): void => {
    const slot = document.getElementById('calendar-tab-slot');
    if (!slot) return;
    slot.innerHTML = renderCalendarTab(
      config.calendar_url || DEFAULT_CALENDAR_URL,
      chatUi.statuses[CALENDAR_PROVIDER_ID],
    );
  };

  const measureCalendarHostRect = (): ChatRect | null => {
    const host = document.getElementById('calendar-webview-host');
    if (!host) return null;
    const r = host.getBoundingClientRect();
    if (r.width < 200 || r.height < 160) {
      return null;
    }
    return {
      x: r.left,
      y: r.top,
      width: r.width,
      height: r.height,
    };
  };

  const syncActiveCalendarWebview = async (): Promise<void> => {
    if (controller.getState() !== 'expanded' || controller.getActiveTab() !== 'calendar') {
      return;
    }
    const rect = measureCalendarHostRect();
    if (!rect) return;
    try {
      const status = await showChatWebview(CALENDAR_PROVIDER_ID, rect);
      chatUi.statuses[status.provider_id] = status;
      if (controller.getState() === 'expanded' && controller.getActiveTab() === 'calendar') {
        refreshCalendarTabSlot();
      }
    } catch (err) {
      chatUi.statuses[CALENDAR_PROVIDER_ID] = {
        provider_id: CALENDAR_PROVIDER_ID,
        status: 'error',
        message: String(err),
        current_url: config.calendar_url || DEFAULT_CALENDAR_URL,
      };
      if (controller.getState() === 'expanded' && controller.getActiveTab() === 'calendar') {
        refreshCalendarTabSlot();
      }
    }
  };

  const setChatFeedback = (kind: 'info' | 'success' | 'error', message: string): void => {
    if (chatFeedbackTimer !== null) {
      window.clearTimeout(chatFeedbackTimer);
      chatFeedbackTimer = null;
    }
    chatUi.feedback = { kind, message };
    const el = document.getElementById('chat-toolbar-feedback');
    if (el) {
      el.className = `chat-feedback is-${kind}`;
      el.textContent = message;
    }
    chatFeedbackTimer = window.setTimeout(() => {
      chatFeedbackTimer = null;
      chatUi.feedback = null;
      const cur = document.getElementById('chat-toolbar-feedback');
      if (cur) {
        cur.className = 'chat-feedback is-hidden';
        cur.textContent = '';
      }
    }, 2400);
  };

  const measureChatHostRect = (): ChatRect | null => {
    const host = document.getElementById('chat-webview-host');
    if (!host) return null;
    const r = host.getBoundingClientRect();
    if (r.width < 200 || r.height < 160) {
      return null;
    }
    return {
      x: r.left,
      y: r.top,
      width: r.width,
      height: r.height,
    };
  };

  const syncActiveChatWebview = async (): Promise<void> => {
    if (controller.getState() !== 'expanded' || controller.getActiveTab() !== 'chat') {
      return;
    }
    const providerId = chatUi.activeProviderId;
    if (providerId === GEMINI_API_PROVIDER_ID) {
      await hideChatWebviews().catch(() => {});
      return;
    }
    const rect = measureChatHostRect();
    if (!rect) return;

    try {
      const status = await showChatWebview(providerId, rect);
      chatUi.statuses[status.provider_id] = status;
      if (controller.getState() === 'expanded' && controller.getActiveTab() === 'chat') {
        refreshChatTabSlot();
      }
    } catch (err) {
      chatUi.statuses[providerId] = {
        provider_id: providerId,
        status: 'error',
        message: String(err),
        current_url: null,
      };
      if (controller.getState() === 'expanded' && controller.getActiveTab() === 'chat') {
        refreshChatTabSlot();
      }
    }
  };

  const refreshTextToolsTabSlot = (preserveFocus = false): void => {
    const slot = document.getElementById('text-tab-slot');
    if (!slot) return;

    const prevArea = document.getElementById('text-tools-editor') as HTMLTextAreaElement | null;
    const wasFocused = preserveFocus && prevArea !== null && document.activeElement === prevArea;
    const selStart = wasFocused ? prevArea.selectionStart : null;
    const selEnd = wasFocused ? prevArea.selectionEnd : null;
    const scrollTop = prevArea ? prevArea.scrollTop : 0;

    slot.innerHTML = renderTextToolsTab(textToolsUi);

    const nextArea = document.getElementById('text-tools-editor') as HTMLTextAreaElement | null;
    if (nextArea) {
      nextArea.scrollTop = scrollTop;
      if (wasFocused) {
        nextArea.focus();
        if (selStart !== null && selEnd !== null) {
          const maxLen = nextArea.value.length;
          nextArea.setSelectionRange(Math.min(selStart, maxLen), Math.min(selEnd, maxLen));
        }
      }
    }
  };

  const pushTextUndoSnapshot = (snapshot: string): void => {
    const stack = textToolsUi.undoStack;
    if (stack.length > 0 && stack[stack.length - 1] === snapshot) {
      return;
    }
    stack.push(snapshot);
    if (stack.length > 50) {
      stack.shift();
    }
  };

  const setTextToolsStatus = (status: TextToolsStatus | null, autoClearMs = 0): void => {
    if (textStatusTimer !== null) {
      window.clearTimeout(textStatusTimer);
      textStatusTimer = null;
    }
    textToolsUi.status = status;

    const banner = document.getElementById('text-tools-status');
    if (banner) {
      if (status) {
        banner.className = `text-status-banner is-${status.kind}`;
        banner.textContent = status.message;
      } else {
        banner.className = 'text-status-banner is-hidden';
        banner.textContent = '';
      }
    }

    if (status && autoClearMs > 0) {
      textStatusTimer = window.setTimeout(() => {
        textStatusTimer = null;
        if (textToolsUi.status === status) {
          setTextToolsStatus(null);
        }
      }, autoClearMs);
    }
  };

  const applyEditorTextChange = (
    nextText: string,
    status: TextToolsStatus | null,
    recordUndo = true,
    autoClearMs = 3600,
  ): void => {
    if (recordUndo && nextText !== textToolsUi.text) {
      pushTextUndoSnapshot(textToolsUi.text);
    }
    textToolsUi.text = nextText;
    textToolsUi.lastProgrammaticText = nextText;
    textToolsUi.status = status;
    refreshTextToolsTabSlot(true);
    if (status && autoClearMs > 0) {
      setTextToolsStatus(status, autoClearMs);
    }
  };

  const undoLastTextAction = (): void => {
    if (textToolsUi.undoStack.length === 0) return;
    const prev = textToolsUi.undoStack.pop() ?? '';
    textToolsUi.text = prev;
    textToolsUi.lastProgrammaticText = prev;
    refreshTextToolsTabSlot(true);
    setTextToolsStatus({ kind: 'info', message: tr('Последнее действие отменено', 'Last action undone') }, 2600);
  };

  const runTextTranslation = async (): Promise<void> => {
    const sourceText = textToolsUi.text;
    if (!sourceText.trim()) {
      setTextToolsStatus({ kind: 'error', message: tr('Введите или вставьте текст для перевода', 'Enter or paste text to translate') }, 3000);
      return;
    }

    const reqId = ++translateReqSeq;
    textToolsUi.openLangMenu = null;
    textToolsUi.translating = true;
    textToolsUi.status = { kind: 'info', message: tr('Выполняю перевод…', 'Translating…') };
    if (controller.getActiveTab() === 'text') {
      refreshTextToolsTabSlot(false);
    }

    try {
      const res = await translateText(sourceText, textToolsUi.sourceLang, textToolsUi.targetLang);
      if (reqId !== translateReqSeq) return;

      textToolsUi.translating = false;
      const srcCode = getLangShortLabel(res.detected_source, SOURCE_LANGS);
      const tgtCode = getLangShortLabel(res.target_lang, TARGET_LANGS);
      const cacheTag = res.from_cache ? tr(' · кэш', ' · cached') : '';
      applyEditorTextChange(
        res.translated_text,
        {
          kind: 'success',
          message: `${tr('Переведено', 'Translated')}: ${srcCode} → ${tgtCode} (${res.provider}${cacheTag})`,
        },
        true,
        5000,
      );
    } catch (err) {
      if (reqId !== translateReqSeq) return;
      textToolsUi.translating = false;
      textToolsUi.status = { kind: 'error', message: String(err) };
      if (controller.getActiveTab() === 'text') {
        refreshTextToolsTabSlot(false);
      }
    }
  };

  const refreshClipboardTabSlot = (preserveInputFocus = false): void => {
    const slot = document.getElementById('clipboard-tab-slot');
    if (!slot) return;

    let selPos: number | null = null;
    const prevInput = document.getElementById('clipboard-search') as HTMLInputElement | null;
    if (preserveInputFocus && prevInput && document.activeElement === prevInput) {
      selPos = prevInput.selectionStart;
    }

    slot.innerHTML = renderClipboardTab(latestClipboard, config.clipboard, clipboardUi);

    if (preserveInputFocus) {
      const nextInput = document.getElementById('clipboard-search') as HTMLInputElement | null;
      if (nextInput) {
        nextInput.focus();
        if (selPos !== null) {
          nextInput.setSelectionRange(selPos, selPos);
        }
      }
    }
  };

  const refreshWeatherTabSlot = (preserveInputFocus = false): void => {
    const slot = document.getElementById('weather-tab-slot');
    if (!slot) return;

    let selPos: number | null = null;
    const prevInput = document.getElementById('weather-city-input') as HTMLInputElement | null;
    if (preserveInputFocus && prevInput && document.activeElement === prevInput) {
      selPos = prevInput.selectionStart;
    }

    slot.innerHTML = renderWeatherTab(latestWeather, config.weather, weatherUi);

    if (preserveInputFocus && weatherUi.cityPickerOpen) {
      const nextInput = document.getElementById('weather-city-input') as HTMLInputElement | null;
      if (nextInput) {
        nextInput.focus();
        if (selPos !== null) {
          nextInput.setSelectionRange(selPos, selPos);
        }
      }
    }
  };

  const closeCityPicker = (): void => {
    if (!weatherUi.cityPickerOpen) return;
    weatherUi.cityPickerOpen = false;
    weatherUi.searching = false;
    controller.setPinnedOpen(false);
    void setWindowFocusable(false);
    if (controller.getActiveTab() === 'weather') {
      refreshWeatherTabSlot();
    }
  };

  const openCityPicker = (): void => {
    weatherUi.cityPickerOpen = true;
    controller.setPinnedOpen(true);
    void setWindowFocusable(true);
    refreshWeatherTabSlot();
    window.setTimeout(() => {
      const input = document.getElementById('weather-city-input') as HTMLInputElement | null;
      input?.focus();
    }, 30);
  };

  const syncPillLyricsTicker = (): void => {
    const canShow =
      config.pill.show_pill_lyrics &&
      controller.getState() === 'idle' &&
      latestMedia.active &&
      latestMedia.is_playing &&
      Boolean(latestLyrics && latestLyrics.synced && latestLyrics.lines.length > 0);

    const updateActiveLine = (): void => {
      if (!canShow || !latestLyrics || !latestLyrics.synced || latestLyrics.lines.length === 0) {
        if (pillLyricLine !== null) {
          pillLyricLine = null;
          refreshIdlePill();
        }
        return;
      }
      const posMs = computeCurrentPositionMs(latestMedia);
      const idx = findActiveLyricIndex(latestLyrics.lines, posMs);
      const nextText = idx >= 0 ? latestLyrics.lines[idx].text.trim() : null;
      const normalized = nextText && nextText.length > 0 ? nextText : null;
      if (normalized !== pillLyricLine) {
        pillLyricLine = normalized;
        refreshIdlePill();
      }
    };

    if (canShow) {
      updateActiveLine();
      if (pillLyricsTickerId === null) {
        pillLyricsTickerId = window.setInterval(updateActiveLine, 320);
      }
    } else {
      if (pillLyricsTickerId !== null) {
        window.clearInterval(pillLyricsTickerId);
        pillLyricsTickerId = null;
      }
      if (pillLyricLine !== null) {
        pillLyricLine = null;
        refreshIdlePill();
      }
    }
  };

  const syncProgressTicker = (): void => {
    const hasPlayer = activeTabHasKind(['player_full', 'player_mini']);
    const shouldRun =
      controller.getState() === 'expanded' &&
      hasPlayer &&
      latestMedia.active &&
      latestMedia.is_playing;

    const tickProgress = (): void => {
      updatePlayerTimelineDom(latestMedia, latestLyrics);
      const fills = tabContent.querySelectorAll<HTMLElement>('[data-wg-progress-fill]');
      if (fills.length > 0 && latestMedia.duration_ms > 0) {
        const pos = computeCurrentPositionMs(latestMedia);
        const pct = Math.min(100, Math.max(0, (pos / latestMedia.duration_ms) * 100));
        fills.forEach((el) => {
          el.style.width = `${pct.toFixed(1)}%`;
        });
      }
    };

    if (shouldRun && progressTickerId === null) {
      tickProgress();
      progressTickerId = window.setInterval(tickProgress, 250);
    } else if (!shouldRun && progressTickerId !== null) {
      window.clearInterval(progressTickerId);
      progressTickerId = null;
    }
  };

  // Контекст рендера отдельных карточек виджетов (для точечного обновления без перерисовки вкладки)
  const buildWidgetsContext = (): WidgetsRenderContext => {
    const activeTab = controller ? controller.getActiveTab() : 'home';
    return {
      tabId: activeTab,
      widgets: getWidgetsForTab(activeTab, config.tabs) || [],
      stats: latestStats,
      media: latestMedia,
      volume: latestVolume,
      lyrics: latestLyrics,
      palette: currentPalette,
      shortcuts: latestShortcuts,
      fileDragHover,
      weather: latestWeather,
      recording: latestRecording,
      notesData: latestNotes,
      timers: latestTimers,
      controlSnapshot: controlUi.snapshot,
      disks: latestDisks,
      visibleTabIds: getVisibleTabs(config.tabs).map((t) => t.id),
      countdownEditingIds,
      eyeBreakStates,
      randomResults,
      systemWidgets,
      extraWidgets,
      pillConfig: config.pill,
    };
  };

  // Точечное обновление карточек указанного типа виджета на текущей вкладке без перезагрузки DOM
  const patchWidgetsByKind = (kind: TabWidgetKind): void => {
    if (controller.getState() !== 'expanded') return;
    const widgets = getWidgetsForTab(controller.getActiveTab(), config.tabs);
    if (!widgets || widgets.length === 0) return;
    const ctx = buildWidgetsContext();
    for (const w of widgets) {
      if (w.kind === kind) {
        patchSingleWidgetCard(tabContent, w, ctx);
      }
    }
  };

  // Загружает данные системных виджетов этапа 3 только если они реально присутствуют на активной вкладке
  const loadActiveSystemWidgets = async (forceCleanupScan = false): Promise<void> => {
    if (controller.getState() !== 'expanded' || !isComposableTab(controller.getActiveTab())) {
      return;
    }
    const tasks: Array<Promise<void>> = [];

    if (activeTabHasKind(['top_processes'])) {
      tasks.push(
        widgetsGetTopProcesses(systemWidgets.procSortBy)
          .then((list) => {
            systemWidgets.processes = list;
            if (canSafelyRefreshActiveWidgets()) patchWidgetsByKind('top_processes');
          })
          .catch(() => {}),
      );
    }
    if (activeTabHasKind(['gpu_status'])) {
      tasks.push(
        widgetsGetGpuStatus()
          .then((gpu) => {
            systemWidgets.gpuStatus = gpu;
            if (canSafelyRefreshActiveWidgets()) patchWidgetsByKind('gpu_status');
          })
          .catch(() => {}),
      );
    }
    if (activeTabHasKind(['audio_outputs'])) {
      tasks.push(
        widgetsListAudioOutputs()
          .then((devs) => {
            systemWidgets.audioOutputs = devs;
            if (canSafelyRefreshActiveWidgets()) patchWidgetsByKind('audio_outputs');
          })
          .catch(() => {}),
      );
    }
    if (activeTabHasKind(['local_ports'])) {
      tasks.push(
        widgetsGetLocalPorts()
          .then((ports) => {
            systemWidgets.localPorts = ports;
            if (canSafelyRefreshActiveWidgets()) patchWidgetsByKind('local_ports');
          })
          .catch(() => {}),
      );
    }
    if (
      activeTabHasKind(['cleanup_tool']) &&
      (systemWidgets.cleanupStats === null || forceCleanupScan)
    ) {
      systemWidgets.cleanupBusy = 'scan';
      patchWidgetsByKind('cleanup_tool');
      tasks.push(
        widgetsGetCleanupStats()
          .then((stats) => {
            systemWidgets.cleanupStats = stats;
          })
          .catch(() => {})
          .finally(() => {
            systemWidgets.cleanupBusy = null;
            if (canSafelyRefreshActiveWidgets()) patchWidgetsByKind('cleanup_tool');
          }),
      );
    }
    if (
      activeTabHasKind(['currency_rates']) &&
      (extraWidgets.fxRates === null || Date.now() - lastCurrencyFetchedAt > 600_000)
    ) {
      tasks.push(refreshCurrencyData(false));
    }
    if (activeTabHasKind(['steam_hub'])) {
      tasks.push(
        widgetsGetSteamHub()
          .then((hub) => {
            extraWidgets.steamHub = hub;
            if (canSafelyRefreshActiveWidgets()) patchWidgetsByKind('steam_hub');
          })
          .catch(() => {}),
      );
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  };

  const refreshCurrencyData = async (force = false): Promise<void> => {
    extraWidgets.fxLoading = true;
    try {
      const [fx, crypto] = await Promise.all([
        getCurrencyRates().catch(() => extraWidgets.fxRates),
        widgetsGetCryptoRates(force).catch(() => extraWidgets.cryptoRates),
      ]);
      extraWidgets.fxRates = fx;
      extraWidgets.cryptoRates = crypto;
      lastCurrencyFetchedAt = Date.now();
      if (config.pill.show_currency) {
        refreshIdlePill();
      }
      if (controller.getState() === 'expanded' && activeTabHasKind(['currency_rates'])) {
        patchWidgetsByKind('currency_rates');
      }
    } finally {
      extraWidgets.fxLoading = false;
    }
  };

  // Запускает редкий 15-минутный опрос курсов, ТОЛЬКО если пользователь включил их показ в пилюле
  const syncPillCurrencyScheduler = (): void => {
    const enabled = Boolean(config.pill.show_currency);
    if (enabled) {
      if (lastCurrencyFetchedAt === 0 || Date.now() - lastCurrencyFetchedAt > 900_000) {
        void refreshCurrencyData(false);
      }
      if (pillCurrencyTimerId === null) {
        pillCurrencyTimerId = window.setInterval(() => {
          void refreshCurrencyData(false);
        }, 900_000);
      }
    } else if (pillCurrencyTimerId !== null) {
      window.clearInterval(pillCurrencyTimerId);
      pillCurrencyTimerId = null;
    }
  };

  const pollSystemWidgetsLive = async (): Promise<void> => {
    if (systemWidgetsLiveInFlight) return;
    if (
      controller.getState() !== 'expanded' ||
      !isComposableTab(controller.getActiveTab())
    ) {
      return;
    }
    const needProc = activeTabHasKind(['top_processes']);
    const needGpu = activeTabHasKind(['gpu_status']);
    if (!needProc && !needGpu) return;

    systemWidgetsLiveInFlight = true;
    try {
      const jobs: Array<Promise<void>> = [];
      if (needProc) {
        jobs.push(
          widgetsGetTopProcesses(systemWidgets.procSortBy)
            .then((list) => {
              systemWidgets.processes = list;
              if (canSafelyRefreshActiveWidgets()) patchWidgetsByKind('top_processes');
            })
            .catch(() => {}),
        );
      }
      if (needGpu) {
        jobs.push(
          widgetsGetGpuStatus()
            .then((gpu) => {
              systemWidgets.gpuStatus = gpu;
              if (canSafelyRefreshActiveWidgets()) patchWidgetsByKind('gpu_status');
            })
            .catch(() => {}),
        );
      }
      await Promise.all(jobs);
    } finally {
      systemWidgetsLiveInFlight = false;
    }
  };

  // Таймер системных виджетов (запущен только при раскрытом острове, 0% CPU в простое)
  const syncSystemWidgetsTicker = (): void => {
    const expanded = controller.getState() === 'expanded';
    const hasPowerClock =
      expanded && systemWidgets.powerStatus.active && activeTabHasKind(['power_timer']);
    const hasLivePoll =
      expanded && activeTabHasKind(['top_processes', 'gpu_status']);
    const shouldRun = hasPowerClock || hasLivePoll;

    if (shouldRun && systemWidgetsTickerId === null) {
      systemWidgetsTickCounter = 0;
      systemWidgetsTickerId = window.setInterval(() => {
        systemWidgetsTickCounter += 1;
        if (systemWidgets.powerStatus.active && activeTabHasKind(['power_timer'])) {
          const text = formatPowerCountdown(systemWidgets.powerStatus.target_unix_ms);
          tabContent.querySelectorAll<HTMLElement>('[data-wg-power-clock]').forEach((el) => {
            el.textContent = text;
          });
        }
        if (systemWidgetsTickCounter % 2 === 0) {
          void pollSystemWidgetsLive();
        }
      }, 1000);
    } else if (!shouldRun && systemWidgetsTickerId !== null) {
      window.clearInterval(systemWidgetsTickerId);
      systemWidgetsTickerId = null;
    }
  };

  // Поиск виджета на Главной или в любой пользовательской вкладке
  const findWidgetInTabs = (
    widgetId: string,
  ): { widget: TabWidgetInstance; isHome: boolean; customIdx: number; idx: number } | null => {
    const home = config.tabs?.home_widgets;
    if (Array.isArray(home)) {
      const idx = home.findIndex((w) => w.id === widgetId);
      if (idx >= 0) {
        return { widget: home[idx], isHome: true, customIdx: -1, idx };
      }
    }
    const customs = config.tabs?.custom_tabs || [];
    for (let k = 0; k < customs.length; k += 1) {
      const idx = customs[k].widgets.findIndex((w) => w.id === widgetId);
      if (idx >= 0) {
        return { widget: customs[k].widgets[idx], isHome: false, customIdx: k, idx };
      }
    }
    return null;
  };

  // Сохраняет настройки виджета без полного перерендера вкладки и без мигания анимации
  const mutateWidgetData = (
    widgetId: string,
    mutator: (widget: TabWidgetInstance) => void,
    options?: { persist?: boolean; patchDom?: boolean },
  ): TabWidgetInstance | null => {
    const found = findWidgetInTabs(widgetId);
    if (!found || !config.tabs) return null;

    const clonedWidget: TabWidgetInstance = {
      ...found.widget,
      settings: { ...(found.widget.settings || {}) },
    };
    mutator(clonedWidget);

    const nextTabs = { ...config.tabs };
    if (found.isHome && Array.isArray(nextTabs.home_widgets)) {
      const nextHome = [...nextTabs.home_widgets];
      nextHome[found.idx] = clonedWidget;
      nextTabs.home_widgets = nextHome;
    } else if (!found.isHome && Array.isArray(nextTabs.custom_tabs)) {
      const nextCustoms = [...nextTabs.custom_tabs];
      const targetTab = nextCustoms[found.customIdx];
      if (!targetTab) return null;
      const nextList = [...targetTab.widgets];
      nextList[found.idx] = clonedWidget;
      nextCustoms[found.customIdx] = { ...targetTab, widgets: nextList };
      nextTabs.custom_tabs = nextCustoms;
    }

    config.tabs = nextTabs;
    if (options?.patchDom !== false) {
      patchSingleWidgetCard(tabContent, clonedWidget, buildWidgetsContext());
    }
    if (options?.persist !== false) {
      lastTabsLayoutSig = JSON.stringify(nextTabs);
      void updateTabsConfig(nextTabs).catch((err) =>
        console.error('Widget settings save error:', err),
      );
    }
    return clonedWidget;
  };

  const getOrInitEyeBreak = (widget: TabWidgetInstance): EyeBreakRuntimeState => {
    const existing = eyeBreakStates.get(widget.id);
    if (existing) return existing;
    const workMin =
      typeof widget.settings?.work_min === 'number' && widget.settings.work_min > 0
        ? widget.settings.work_min
        : 20;
    const created: EyeBreakRuntimeState = {
      workMin,
      phase: 'work',
      running: false,
      remainingSec: workMin * 60,
    };
    eyeBreakStates.set(widget.id, created);
    return created;
  };

  // Мягкий звуковой сигнал переключения фазы 20-20-20 через Web Audio API
  const playGentleChime = (): void => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.11);
        gain.gain.setValueAtTime(0.001, now + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.055, now + i * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.11);
        osc.stop(now + i * 0.11 + 0.3);
      });
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 650);
    } catch {
      // Аудио не критично
    }
  };

  const syncEyeBreakTicker = (): void => {
    let anyRunning = false;
    for (const [wid, st] of eyeBreakStates.entries()) {
      if (!findWidgetInTabs(wid)) {
        eyeBreakStates.delete(wid);
        continue;
      }
      if (st.running) {
        anyRunning = true;
      }
    }

    if (anyRunning && eyeBreakIntervalId === null) {
      eyeBreakIntervalId = window.setInterval(() => {
        let stillRunning = false;
        for (const [wid, st] of eyeBreakStates.entries()) {
          const found = findWidgetInTabs(wid);
          if (!found) {
            eyeBreakStates.delete(wid);
            continue;
          }
          if (!st.running) continue;
          stillRunning = true;
          st.remainingSec -= 1;

          if (st.remainingSec <= 0) {
            if (st.phase === 'work') {
              st.phase = 'rest';
              st.remainingSec = 20;
              playGentleChime();
              controller.showNotification({
                title: tr('Перерыв для глаз (20-20-20)', 'Eye break (20-20-20)'),
                subtitle: tr('Посмотрите 20 секунд вдаль на 6 метров', 'Look 20 ft (6 m) away for 20 seconds'),
                durationMs: 5000,
              });
            } else {
              st.phase = 'work';
              st.remainingSec = st.workMin * 60;
              playGentleChime();
              controller.showNotification({
                title: tr('Отдых завершён', 'Rest finished'),
                subtitle: tr(`Следующий цикл: ${st.workMin} мин`, `Next cycle: ${st.workMin} min`),
                durationMs: 3200,
              });
            }
            patchSingleWidgetCard(tabContent, found.widget, buildWidgetsContext());
          } else {
            const clockEl = tabContent.querySelector<HTMLElement>(
              `[data-wg-eye-clock="${CSS.escape(wid)}"]`,
            );
            if (clockEl) {
              clockEl.textContent = formatRecDuration(st.remainingSec);
            }
          }
        }
        if (!stillRunning && eyeBreakIntervalId !== null) {
          window.clearInterval(eyeBreakIntervalId);
          eyeBreakIntervalId = null;
        }
      }, 1000);
    } else if (!anyRunning && eyeBreakIntervalId !== null) {
      window.clearInterval(eyeBreakIntervalId);
      eyeBreakIntervalId = null;
    }
  };

  const renderTabContent = (tabId: TabId): void => {
    tabContent.innerHTML = renderTabBody(tabId, {
      stats: latestStats,
      pill: config.pill,
      media: latestMedia,
      volume: latestVolume,
      lyrics: latestLyrics,
      palette: currentPalette,
      shortcuts: latestShortcuts,
      fileDragHover,
      weather: latestWeather,
      weatherConfig: config.weather,
      weatherUi,
      clipboard: latestClipboard,
      clipboardConfig: config.clipboard,
      clipboardUi,
      screenshotConfig: config.screenshot,
      textToolsUi,
      chatConfig: config.chat,
      chatUi,
      calendarUrl: config.calendar_url || DEFAULT_CALENDAR_URL,
      calendarStatus: chatUi.statuses[CALENDAR_PROVIDER_ID],
      recording: latestRecording,
      shelfItems: latestShelf,
      shelfDragHover,
      notesData: latestNotes,
      notesUi,
      timers: latestTimers,
      controlUi,
      phoneUi,
      agentsSnap,
      tabsConfig: config.tabs,
      disks: latestDisks,
      countdownEditingIds,
      eyeBreakStates,
      randomResults,
      systemWidgets,
      extraWidgets,
    });
    syncProgressTicker();
    syncControlTicker();
    syncSystemWidgetsTicker();
  };

  const showNotificationInSlot = (payload: NotificationPayload): void => {
    notifSlot.innerHTML = '';
    notifSlot.appendChild(
      renderNotificationContent(
        payload,
        () => payload.onAction?.(),
        () => controller.dismissNotification(),
      ),
    );
  };

  const loadLyricsForCurrentTrack = async (media: MediaStatePayload): Promise<void> => {
    if (!media.active || !media.title) {
      latestLyrics = null;
      return;
    }
    const targetKey = media.track_key;
    const fetched = await fetchLyrics(
      media.track_key,
      media.title,
      media.artist,
      media.album,
      media.duration_ms,
    );
    if (latestMedia.track_key !== targetKey) {
      return;
    }
    latestLyrics = fetched;
    if (controller.getState() === 'expanded' && document.getElementById('home-player-slot')) {
      refreshHomePlayerSlot();
    }
    syncPillLyricsTicker();
  };

  const handleActionTileClick = async (tileId: ActionTileId): Promise<void> => {
    switch (tileId) {
      case 'terminal':
        try {
          await actionOpenTerminal();
        } catch (err) {
          controller.showNotification({
            title: tr('Не удалось открыть терминал', 'Failed to open terminal'),
            subtitle: String(err),
            durationMs: 3000,
          });
        }
        return;

      case 'fullscreen':
        controller.forceIdle();
        try {
          const [w, h] = await actionScreenshotFullscreen();
          controller.showNotification({
            title: tr('Скриншот экрана в буфере', 'Screenshot copied to clipboard'),
            subtitle: `${w} × ${h} px`,
            durationMs: 2800,
          });
        } catch (err) {
          controller.showNotification({
            title: tr('Ошибка скриншота', 'Screenshot error'),
            subtitle: String(err),
            durationMs: 3000,
          });
        }
        return;

      case 'region':
      case 'qr':
      case 'ocr':
      case 'picker':
        controller.forceIdle();
        try {
          await startScreenshotOverlay(tileId);
        } catch (err) {
          controller.showNotification({
            title: tr('Не удалось открыть захват', 'Failed to start capture'),
            subtitle: String(err),
            durationMs: 3000,
          });
        }
        return;

      case 'voice':
        controller.forceIdle();
        void startVoiceTyping(true).catch((err) => {
          controller.showNotification({
            title: tr('Ошибка голосового ввода', 'Voice typing error'),
            subtitle: String(err),
            durationMs: 2400,
          });
        });
        return;

      case 'record':
        if (latestRecording.recording) {
          void stopScreenRecording();
          return;
        }
        controller.forceIdle();
        try {
          await startScreenshotOverlay('record');
        } catch (err) {
          controller.showNotification({
            title: tr('Не удалось открыть запись экрана', 'Failed to start screen recording'),
            subtitle: String(err),
            durationMs: 3000,
          });
        }
        return;
    }
  };

  controller = new IslandController(
    bgPath,
    clipPath,
    surfaceEl,
    config,
    {
      onStateChange: (state) => {
        surfaceEl.dataset.state = state;
        if (state === 'expanded') {
          if (unreadWinNotifs > 0) {
            unreadWinNotifs = 0;
            refreshIdlePill();
          }
          const activeTab = controller.getActiveTab();
          if (isComposableTab(activeTab)) {
            const pSig = `${latestMedia.track_key}|${latestMedia.is_playing}|${latestMedia.thumbnail ? 1 : 0}`;
            if (pSig !== lastRenderedPlayerSig) {
              lastRenderedPlayerSig = pSig;
              if (activeTabHasKind(['player_mini'])) {
                patchMiniPlayerWidgets(tabContent, latestMedia, latestVolume, currentPalette);
              }
              if (document.getElementById('home-player-slot')) {
                refreshHomePlayerSlot();
              }
            }
            updateVolumeDom(latestVolume, controlUi.draggingSlider);
            updateControlMasterVolumeDom(latestVolume, controlUi.draggingSlider);
            tabContent.querySelectorAll<HTMLElement>('[data-wg-master-pct]').forEach((h) => {
              h.textContent = `${latestVolume.muted ? 0 : latestVolume.level}%`;
            });
            if (activeTabHasKind(['pc_monitor', 'volume_mixer'])) {
              void loadControlSnapshot(false);
            }
            void loadActiveSystemWidgets(false);
          } else if (activeTab === 'weather') {
            refreshWeatherTabSlot();
          } else if (activeTab === 'clipboard') {
            refreshClipboardTabSlot();
          } else if (activeTab === 'text') {
            refreshTextToolsTabSlot();
          } else if (activeTab === 'chat') {
            refreshChatTabSlot();
          } else if (activeTab === 'calendar') {
            refreshCalendarTabSlot();
          } else if (activeTab === 'shelf') {
            refreshShelfTabSlot();
          } else if (activeTab === 'notes') {
            refreshNotesTabSlot();
          } else if (activeTab === 'control') {
            refreshControlTabSlot();
            void loadControlSnapshot(controlUi.snapshot === null);
          } else if (activeTab === 'phone') {
            refreshPhoneTabSlot();
            void loadPhoneStatus();
          } else if (activeTab === 'agents') {
            refreshAgentsTabSlot();
          }
        } else {
          closeCityPicker();
          textToolsUi.openLangMenu = null;
          notesUi.reminderMenuOpen = false;
          notesUi.addingFolder = false;
          void hideChatWebviews();
          void setWindowFocusable(false);
        }
        syncProgressTicker();
        syncControlTicker();
        syncSystemWidgetsTicker();
        syncPillLyricsTicker();
        const g = controller.getCurrentGeometry();
        updateSkinTopForFrame(g.x, g.y, g.width, g.radius);
      },
      onExpandedSettled: () => {
        if (controller.getActiveTab() === 'chat') {
          void syncActiveChatWebview();
        } else if (controller.getActiveTab() === 'calendar') {
          void syncActiveCalendarWebview();
        }
      },
      onFrameGeometry: (x, y, width, _height, radius) => {
        updateGarlandForFrame(x, y, width, radius);
        updateSkinTopForFrame(x, y, width, radius);
      },
      onContentVisibilityChange: (visible) => {
        surfaceEl.classList.toggle('is-content-visible', visible);
      },
      onNotificationShow: showNotificationInSlot,
      onTabChange: (tab) => {
        if (tab !== 'weather') {
          closeCityPicker();
        }
        if (tab !== 'text') {
          textToolsUi.openLangMenu = null;
        }
        if (tab !== 'chat' && tab !== 'calendar') {
          void hideChatWebviews();
        }
        if (tab !== 'notes') {
          notesUi.reminderMenuOpen = false;
          notesUi.addingFolder = false;
        }
        void setShelfTabActive(tab === 'shelf');
        if (tab !== 'clipboard' && tab !== 'text' && tab !== 'notes' && tab !== 'phone') {
          void setWindowFocusable(false);
        }
        renderTabsHeader(tab);
        updateAgentsHeaderBtn();
        renderTabContent(tab);
        if (tab === 'chat' && controller.getState() === 'expanded') {
          window.requestAnimationFrame(() => {
            void syncActiveChatWebview();
          });
        } else if (tab === 'calendar' && controller.getState() === 'expanded') {
          window.requestAnimationFrame(() => {
            void syncActiveCalendarWebview();
          });
        }
        if (tab === 'control' && controller.getState() === 'expanded') {
          void loadControlSnapshot(controlUi.snapshot === null);
        } else if (
          isComposableTab(tab) &&
          controller.getState() === 'expanded' &&
          activeTabHasKind(['pc_monitor', 'volume_mixer'])
        ) {
          void loadControlSnapshot(false);
        }
        if (tab === 'phone' && controller.getState() === 'expanded') {
          void loadPhoneStatus();
        }
        if (isComposableTab(tab) && controller.getState() === 'expanded') {
          void loadActiveSystemWidgets(false);
        }
        syncControlTicker();
        syncSystemWidgetsTicker();
      },
    },
    pulsePath,
  );
  applySeasonalMode(config.seasonal_mode);
  {
    const g = controller.getCurrentGeometry();
    updateSkinTopForFrame(g.x, g.y, g.width, g.radius);
  }

  tabsList.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-tab-id]');
    if (!target) return;
    const tabId = target.dataset.tabId as TabId | undefined;
    if (tabId) {
      controller.setActiveTab(tabId);
    }
  });

  if (recStopHeaderBtn) {
    recStopHeaderBtn.addEventListener('click', () => {
      void stopScreenRecording();
    });
  }

  if (recCancelHeaderBtn) {
    recCancelHeaderBtn.addEventListener('click', () => {
      void cancelScreenRecording();
    });
  }

  if (openAgentsBtn) {
    openAgentsBtn.addEventListener('click', () => {
      controller.setActiveTab('agents');
    });
  }

  if (openSettingsBtn) {
    openSettingsBtn.addEventListener('click', () => {
      void openSettingsWindow();
    });
  }

  if (collapseIslandBtn) {
    collapseIslandBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      controller.collapseByUser();
    });
  }

  // Перетаскивание плавающего острова и раскрытие по клику ЛКМ (порог drag = 5px)
  let islandDragCand: {
    startX: number;
    startY: number;
    fromIdle: boolean;
    startedDrag: boolean;
  } | null = null;
  let islandDragActive = false;

  surfaceEl.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || islandDragActive) return;
    const state = controller.getState();
    const target = event.target as HTMLElement;
    const isCollapsed = state === 'idle' || state === 'compact';
    const isFloating = Boolean(config.island_position?.floating);
    const isClickMode = config.expand_mode === 'click';

    if (isCollapsed) {
      if (target.closest('button, a, input')) return;
      if (!isFloating && !isClickMode) return;
      if (isFloating) {
        controller.suppressExpand(400);
      }
      islandDragCand = {
        startX: event.screenX,
        startY: event.screenY,
        fromIdle: true,
        startedDrag: false,
      };
      return;
    }

    if (state === 'expanded' && isFloating) {
      const tabsBar = target.closest('.tabs-bar');
      if (!tabsBar || target.closest('button, a, input, [role="tab"]')) return;
      islandDragCand = {
        startX: event.screenX,
        startY: event.screenY,
        fromIdle: false,
        startedDrag: false,
      };
    }
  });

  window.addEventListener('pointermove', (event) => {
    if (!islandDragCand || islandDragCand.startedDrag) return;
    if (!config.island_position?.floating) return;
    const dist = Math.hypot(
      event.screenX - islandDragCand.startX,
      event.screenY - islandDragCand.startY,
    );
    if (dist < 5) return;

    islandDragCand.startedDrag = true;
    islandDragActive = true;
    controller.suppressExpand(1200);
    surfaceEl.classList.add('is-dragging');
    if (
      controller.getState() === 'expanded' &&
      (controller.getActiveTab() === 'chat' || controller.getActiveTab() === 'calendar')
    ) {
      void hideChatWebviews();
    }
    void startIslandDrag()
      .then((updated) => {
        if (updated) {
          config = updated;
          syncInteractionDataset(updated);
          controller.updateConfig(updated);
          if (controller.getState() === 'expanded') {
            if (controller.getActiveTab() === 'chat') void syncActiveChatWebview();
            else if (controller.getActiveTab() === 'calendar') void syncActiveCalendarWebview();
          }
        }
      })
      .finally(() => {
        islandDragActive = false;
        islandDragCand = null;
        surfaceEl.classList.remove('is-dragging');
      });
  });

  window.addEventListener('pointerup', (event) => {
    if (!islandDragCand) return;
    const cand = islandDragCand;
    islandDragCand = null;
    if (!cand.startedDrag && cand.fromIdle && event.button === 0 && config.expand_mode === 'click') {
      controller.expandByClick();
    }
  });

  window.addEventListener('pointercancel', () => {
    if (!islandDragActive) {
      islandDragCand = null;
    }
  });

  // Сворачивание раскрытого острова по Escape (если не перехвачено внутренним полем/меню)
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && controller.getState() === 'expanded') {
      if (textToolsUi.openLangMenu) {
        textToolsUi.openLangMenu = null;
        refreshTextToolsTabSlot(true);
        return;
      }
      if (notesUi.reminderMenuOpen) {
        notesUi.reminderMenuOpen = false;
        refreshNotesTabSlot();
        return;
      }
      controller.collapseByUser();
    }
  });

  // Вспомогательная мутация настроек тематического дока ярлыков внутри виджета
  const updateCustomDockItems = async (
    widgetId: string,
    mutator: (items: AppShortcut[]) => AppShortcut[],
  ): Promise<void> => {
    const tabs = config.tabs;
    if (!tabs) return;
    const patchList = (list: typeof tabs.home_widgets) =>
      list.map((w) => {
        if (w.id !== widgetId) return w;
        const cur = Array.isArray(w.settings?.items) ? (w.settings!.items as AppShortcut[]) : [];
        return {
          ...w,
          settings: { ...(w.settings || {}), mode: 'custom', items: mutator(cur) },
        };
      });
    const nextTabs = {
      ...tabs,
      home_widgets: patchList(tabs.home_widgets),
      custom_tabs: tabs.custom_tabs.map((ct) => ({
        ...ct,
        widgets: patchList(ct.widgets),
      })),
    };
    const updated = await updateTabsConfig(nextTabs);
    config = updated;
    controller.updateConfig(updated);
    if (controller.getState() === 'expanded' && isComposableTab(controller.getActiveTab())) {
      renderTabContent(controller.getActiveTab());
    }
  };

  // Растягивание и сужение любого блока мышкой прямо в сетке «Главной» и своих вкладок
  tabContent.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const rawTarget = event.target as HTMLElement;
    const resizeHandle = rawTarget.closest<HTMLElement>('[data-wg-resize-handle]');
    if (!resizeHandle) return;
    const cell = resizeHandle.closest<HTMLElement>('.wg-cell');
    const grid = cell?.closest<HTMLElement>('.widgets-tab-grid');
    const widgetId = cell?.dataset.widgetId || '';
    if (!cell || !grid || !widgetId) return;

    event.preventDefault();
    event.stopPropagation();

    const curCols = (Number(cell.dataset.wgCols || '1') === 2 ? 2 : 1) as 1 | 2;
    const curRows = Math.max(1, Math.min(4, Number(cell.dataset.wgRows || '1')));
    const hud = document.createElement('span');
    hud.className = 'wg-size-hud';
    hud.textContent = `${curCols} × ${curRows}`;
    cell.appendChild(hud);
    cell.classList.add('is-resizing');
    controller.setPinnedOpen(true);

    islandWidgetResize = {
      cell,
      handle: resizeHandle,
      grid,
      tabId: controller.getActiveTab(),
      widgetId,
      startCols: curCols,
      startRows: curRows,
      curCols,
      curRows,
      curValid: true,
      startY: event.clientY,
      gridRect: grid.getBoundingClientRect(),
      cellStartRect: cell.getBoundingClientRect(),
      hud,
    };
    try {
      resizeHandle.setPointerCapture(event.pointerId);
    } catch {
      // Безопасно игнорируем
    }
  });

  tabContent.addEventListener('pointermove', (event) => {
    if (!islandWidgetResize) return;
    const st = islandWidgetResize;
    const midX = st.gridRect.left + st.gridRect.width * 0.5;
    let desiredCols: 1 | 2 = st.startCols;
    if (st.cellStartRect.left < midX - 12) {
      desiredCols = event.clientX > st.gridRect.left + st.gridRect.width * 0.54 ? 2 : 1;
    } else {
      desiredCols = event.clientX < st.gridRect.left + st.gridRect.width * 0.46 ? 2 : 1;
    }

    const rowUnit = Math.max(40, st.gridRect.height / 4);
    const dyRows = Math.round((event.clientY - st.startY) / rowUnit);
    const desiredRows = Math.max(1, Math.min(4, st.startRows + dyRows));

    const curList = getWidgetsForTab(st.tabId, config.tabs) || [];
    const fits = canResizeWidgetInGrid(curList, st.widgetId, desiredCols, desiredRows);
    st.curCols = desiredCols;
    st.curRows = desiredRows;
    st.curValid = fits;

    if (fits) {
      st.cell.classList.remove('is-resize-blocked');
      st.cell.style.gridColumn = `span ${desiredCols}`;
      st.cell.style.gridRow = `span ${desiredRows}`;
      st.cell.dataset.wgCols = String(desiredCols);
      st.cell.dataset.wgRows = String(desiredRows);
      st.hud.textContent = `${desiredCols} × ${desiredRows}`;
    } else {
      st.cell.classList.add('is-resize-blocked');
      st.hud.textContent = `${desiredCols} × ${desiredRows} · ${tr('нет места', 'no space')}`;
    }
  });

  const finishIslandWidgetResize = (event: PointerEvent, cancelled: boolean): void => {
    if (!islandWidgetResize) return;
    const st = islandWidgetResize;
    islandWidgetResize = null;
    st.cell.classList.remove('is-resizing', 'is-resize-blocked');
    st.hud.remove();
    try {
      if (st.handle.hasPointerCapture(event.pointerId)) {
        st.handle.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Безопасно игнорируем
    }
    controller.setPinnedOpen(false);

    if (
      cancelled ||
      !st.curValid ||
      (st.curCols === st.startCols && st.curRows === st.startRows) ||
      !config.tabs
    ) {
      st.cell.style.gridColumn = `span ${st.startCols}`;
      st.cell.style.gridRow = `span ${st.startRows}`;
      st.cell.dataset.wgCols = String(st.startCols);
      st.cell.dataset.wgRows = String(st.startRows);
      return;
    }

    const patchList = (list: TabWidgetInstance[]): TabWidgetInstance[] =>
      list.map((w) =>
        w.id === st.widgetId
          ? {
              ...w,
              span: st.curCols === 2 ? 'full' : 'half',
              rows: st.curRows,
            }
          : w,
      );
    const nextTabs = {
      ...config.tabs,
      home_widgets: st.tabId === 'home' ? patchList(config.tabs.home_widgets) : config.tabs.home_widgets,
      custom_tabs: config.tabs.custom_tabs.map((ct) =>
        ct.id === st.tabId ? { ...ct, widgets: patchList(ct.widgets) } : ct,
      ),
    };
    void updateTabsConfig(nextTabs).then((updated) => {
      config = updated;
      controller.updateConfig(updated);
      if (controller.getState() === 'expanded' && isComposableTab(controller.getActiveTab())) {
        renderTabContent(controller.getActiveTab());
      }
    });
  };

  tabContent.addEventListener('pointerup', (ev) => finishIslandWidgetResize(ev, false));
  tabContent.addEventListener('pointercancel', (ev) => finishIslandWidgetResize(ev, true));

  // Перетаскивание блоков мышкой прямо в сетке «Главной» и своих вкладок
  tabContent.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || islandWidgetResize !== null) return;
    const rawTarget = event.target as HTMLElement;
    if (rawTarget.closest('button, input, textarea, select, a, .shortcut-item, [data-wg-resize-handle]')) return;
    const handle = rawTarget.closest<HTMLElement>('[data-wg-drag-handle], .wg-head');
    if (!handle) return;
    const cell = handle.closest<HTMLElement>('.wg-cell');
    const grid = cell?.closest<HTMLElement>('.widgets-tab-grid');
    if (!cell || !grid) return;

    const initialOrder = Array.from(grid.querySelectorAll<HTMLElement>('.wg-cell'))
      .map((el) => el.dataset.widgetId || '')
      .filter(Boolean);
    if (initialOrder.length < 2) return;

    islandWidgetDrag = {
      cell,
      grid,
      tabId: controller.getActiveTab(),
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      initialOrder,
    };
    try {
      cell.setPointerCapture(event.pointerId);
    } catch {
      // Безопасно игнорируем
    }
  });

  tabContent.addEventListener('pointermove', (event) => {
    if (!islandWidgetDrag) return;
    const dist = Math.hypot(
      event.clientX - islandWidgetDrag.startX,
      event.clientY - islandWidgetDrag.startY,
    );
    if (!islandWidgetDrag.dragging && dist > 6) {
      islandWidgetDrag.dragging = true;
      islandWidgetDrag.cell.classList.add('is-dragging');
      controller.setPinnedOpen(true);
    }
    if (!islandWidgetDrag.dragging) return;

    const cells = Array.from(islandWidgetDrag.grid.querySelectorAll<HTMLElement>('.wg-cell'));
    for (const other of cells) {
      if (other === islandWidgetDrag.cell) continue;
      const r = other.getBoundingClientRect();
      if (
        event.clientX >= r.left &&
        event.clientX <= r.right &&
        event.clientY >= r.top &&
        event.clientY <= r.bottom
      ) {
        const dragIdx = cells.indexOf(islandWidgetDrag.cell);
        const otherIdx = cells.indexOf(other);
        if (dragIdx < otherIdx) {
          islandWidgetDrag.grid.insertBefore(islandWidgetDrag.cell, other.nextSibling);
        } else {
          islandWidgetDrag.grid.insertBefore(islandWidgetDrag.cell, other);
        }
        break;
      }
    }
  });

  const finishIslandWidgetDrag = (event: PointerEvent, cancelled: boolean): void => {
    if (!islandWidgetDrag) return;
    const { cell, grid, tabId, dragging, initialOrder } = islandWidgetDrag;
    islandWidgetDrag = null;
    cell.classList.remove('is-dragging');
    try {
      if (cell.hasPointerCapture(event.pointerId)) {
        cell.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Безопасно игнорируем
    }
    if (!dragging) return;
    controller.setPinnedOpen(false);
    if (cancelled) return;

    const orderedIds = Array.from(grid.querySelectorAll<HTMLElement>('.wg-cell'))
      .map((el) => el.dataset.widgetId || '')
      .filter(Boolean);
    if (
      orderedIds.length === 0 ||
      orderedIds.join(',') === initialOrder.join(',') ||
      !config.tabs
    ) {
      return;
    }

    const reorder = (list: TabWidgetInstance[]): TabWidgetInstance[] => {
      const map = new Map(list.map((w) => [w.id, w]));
      const next = orderedIds.map((id) => map.get(id)).filter(Boolean) as TabWidgetInstance[];
      const rest = list.filter((w) => !orderedIds.includes(w.id));
      return [...next, ...rest];
    };
    const nextTabs = {
      ...config.tabs,
      home_widgets:
        tabId === 'home' ? reorder(config.tabs.home_widgets) : config.tabs.home_widgets,
      custom_tabs: config.tabs.custom_tabs.map((ct) =>
        ct.id === tabId ? { ...ct, widgets: reorder(ct.widgets) } : ct,
      ),
    };
    void updateTabsConfig(nextTabs).then((updated) => {
      config = updated;
      controller.updateConfig(updated);
    });
  };

  tabContent.addEventListener('pointerup', (ev) => finishIslandWidgetDrag(ev, false));
  tabContent.addEventListener('pointercancel', (ev) => finishIslandWidgetDrag(ev, true));

  // Привязываем перетаскивание порядка, запуск по клику и удаление по ПКМ в доке ярлыков
  bindShortcutsDockInteractions(tabContent, {
    onLaunch: (path) => {
      void launchShortcut(path).catch((err) => {
        controller.showNotification({
          title: tr('Не удалось запустить', 'Failed to launch'),
          subtitle: String(err),
          durationMs: 3000,
        });
      });
    },
    onRemove: (id, customDockId) => {
      if (customDockId) {
        void updateCustomDockItems(customDockId, (items) => items.filter((s) => s.id !== id));
        return;
      }
      void removeShortcut(id).then((updated) => {
        latestShortcuts = updated;
        refreshHomeShortcutsSlot();
      });
    },
    onReorder: (orderedIds, customDockId) => {
      if (customDockId) {
        void updateCustomDockItems(customDockId, (items) => {
          const map = new Map(items.map((i) => [i.id, i]));
          const reordered = orderedIds.map((oid) => map.get(oid)).filter(Boolean) as AppShortcut[];
          const rest = items.filter((i) => !orderedIds.includes(i.id));
          return [...reordered, ...rest];
        });
        return;
      }
      void reorderShortcuts(orderedIds).then((updated) => {
        latestShortcuts = updated;
      });
    },
  });

  // Нативное вытаскивание файлов с Полки (OLE DoDragDrop) и открытие двойным кликом
  bindShelfDragOut(
    tabContent,
    () => latestShelf.map((item) => item.path),
    {
      onStartDrag: (paths) => {
        void startShelfDrag(paths).catch((err) => {
          controller.showNotification({
            title: tr('Не удалось перетащить файл', 'Failed to drag file'),
            subtitle: String(err),
            durationMs: 2600,
          });
        });
      },
      onOpenFile: (path) => {
        void openExternalTarget(path).catch((err) => {
          controller.showNotification({
            title: tr('Не удалось открыть файл', 'Failed to open file'),
            subtitle: String(err),
            durationMs: 2600,
          });
        });
      },
    },
  );

  // Сохраняем выделение в редакторе заметок при клике по кнопкам форматирования
  tabContent.addEventListener('mousedown', (event) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-note-fmt]')) {
      event.preventDefault();
    }
    if (target.closest('.ctrl-range, #volume-slider')) {
      controlUi.draggingSlider = true;
    }
  });

  tabContent.addEventListener('pointerdown', (event) => {
    const target = event.target as HTMLElement;
    if (target.closest('.ctrl-range, #volume-slider')) {
      controlUi.draggingSlider = true;
    }
  });

  window.addEventListener('mouseup', () => {
    controlUi.draggingSlider = false;
  });

  window.addEventListener('pointerup', () => {
    controlUi.draggingSlider = false;
  });

  window.addEventListener('pointercancel', () => {
    controlUi.draggingSlider = false;
  });

  // Удаление пользовательской папки заметок по ПКМ
  tabContent.addEventListener('contextmenu', (event) => {
    const folderBtn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-note-folder]');
    if (!folderBtn) return;
    const fid = folderBtn.dataset.noteFolder;
    if (!fid || fid === 'all' || fid === 'general') return;
    event.preventDefault();
    latestNotes.folders = latestNotes.folders.filter((f) => f.id !== fid);
    for (const n of latestNotes.notes) {
      if (n.folder_id === fid) n.folder_id = 'general';
    }
    if (notesUi.activeFolderId === fid) {
      notesUi.activeFolderId = 'all';
    }
    saveNotesImmediately();
    refreshNotesTabSlot();
  });

  // Делегирование кликов по плеерам, плиткам, погоде, буферу, полке, заметкам, управлению, телефону, агентам и чату
  tabContent.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;

    // -7. Вкладка «ИИ-агенты» (Antigravity и OpenCode)
    const agentDecideBtn = target.closest<HTMLButtonElement>('[data-agent-decide]');
    if (agentDecideBtn && agentDecideBtn.dataset.agentDecide) {
      const id = agentDecideBtn.dataset.agentDecide;
      const action = (agentDecideBtn.dataset.agentAction || 'allow') as
        | 'allow'
        | 'deny'
        | 'select'
        | 'cancel';
      const selected = agentDecideBtn.dataset.agentSelected;
      void resolveAgentDecision(id, action, selected).then((snap) => {
        agentsSnap = snap;
        refreshAgentsTabSlot();
        updateAgentsHeaderBtn();
        refreshIdlePill();
      });
      return;
    }

    if (target.closest('#btn-agent-copy-ag-hook')) {
      void phoneCopyText(agentsSnap.antigravity_hook_cmd).then(() => {
        controller.showNotification({
          title: tr('Команда хука скопирована', 'Hook command copied'),
          subtitle: tr('Готово для вставки в Antigravity / PowerShell', 'Ready to paste into Antigravity / PowerShell'),
          durationMs: 1200,
        });
      });
      return;
    }

    if (target.closest('#btn-agent-oc-install')) {
      void installOpencodePlugin()
        .then((snap) => {
          agentsSnap = snap;
          refreshAgentsTabSlot();
          controller.showNotification({
            title: tr('Плагин OpenCode установлен', 'OpenCode plugin installed'),
            subtitle: tr('Перезапустите OpenCode для активации', 'Restart OpenCode to activate'),
            durationMs: 2400,
          });
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Ошибка установки плагина', 'Plugin installation error'),
            subtitle: String(err),
            durationMs: 2800,
          });
        });
      return;
    }

    if (target.closest('#btn-agent-oc-uninstall')) {
      void uninstallOpencodePlugin().then((snap) => {
        agentsSnap = snap;
        refreshAgentsTabSlot();
        controller.showNotification({
          title: tr('Плагин OpenCode удалён', 'OpenCode plugin removed'),
          durationMs: 1600,
        });
      });
      return;
    }

    if (target.closest('#btn-agent-clear-hist')) {
      void clearAgentsHistory().then((snap) => {
        agentsSnap = snap;
        refreshAgentsTabSlot();
        updateAgentsHeaderBtn();
        refreshIdlePill();
      });
      return;
    }

    // -6. Вкладка «Телефон»: запуск/остановка локального сервера, QR, отправка и лента
    if (target.closest('#btn-phone-toggle-srv') && !phoneUi.busy) {
      phoneUi.busy = true;
      refreshPhoneTabSlot();
      const op = phoneUi.status.running ? stopPhoneServer() : startPhoneServer();
      void op
        .then((next) => {
          phoneUi.status = next;
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Ошибка сервера телефона', 'Phone server error'),
            subtitle: String(err),
            durationMs: 3200,
          });
        })
        .finally(() => {
          phoneUi.busy = false;
          if (controller.getActiveTab() === 'phone') refreshPhoneTabSlot();
        });
      return;
    }

    if (target.closest('#btn-phone-copy-url') && phoneUi.status.url) {
      void phoneCopyText(phoneUi.status.url).then(() => {
        controller.showNotification({
          title: tr('Ссылка скопирована', 'Link copied'),
          subtitle: phoneUi.status.url ?? undefined,
          durationMs: 1000,
        });
      });
      return;
    }

    if (target.closest('#btn-phone-open-dir')) {
      void phoneOpenReceiveDir().catch((err) => console.error('Open phone dir error:', err));
      return;
    }

    if (target.closest('#btn-phone-send-files')) {
      controller.setPinnedOpen(true);
      void phonePickAndShareFiles()
        .then((items) => {
          phoneUi.status = { ...phoneUi.status, items };
          refreshPhoneTabSlot();
        })
        .finally(() => controller.setPinnedOpen(false));
      return;
    }

    if (target.closest('#btn-phone-send-clip')) {
      void phoneShareClipboard()
        .then((items) => {
          phoneUi.status = { ...phoneUi.status, items };
          refreshPhoneTabSlot();
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Буфер пуст', 'Clipboard is empty'),
            subtitle: String(err),
            durationMs: 2400,
          });
        });
      return;
    }

    if (target.closest('#btn-phone-send-shelf')) {
      void phoneShareFromShelf()
        .then((items) => {
          phoneUi.status = { ...phoneUi.status, items };
          refreshPhoneTabSlot();
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Полка пуста', 'Shelf is empty'),
            subtitle: String(err),
            durationMs: 2400,
          });
        });
      return;
    }

    if (target.closest('#btn-phone-clear')) {
      void phoneClearItems().then((items) => {
        phoneUi.status = { ...phoneUi.status, items };
        refreshPhoneTabSlot();
      });
      return;
    }

    if (target.closest('#btn-phone-send-text')) {
      const txt = phoneUi.draftText.trim();
      if (!txt) return;
      void phoneShareText(txt)
        .then((items) => {
          phoneUi.draftText = '';
          phoneUi.status = { ...phoneUi.status, items };
          refreshPhoneTabSlot();
        })
        .catch((err) => console.error('Phone send text error:', err));
      return;
    }

    const phCopyBtn = target.closest<HTMLButtonElement>('[data-phone-copy-text]');
    if (phCopyBtn && phCopyBtn.dataset.phoneCopyText !== undefined) {
      void phoneCopyText(phCopyBtn.dataset.phoneCopyText).then(() => {
        controller.showNotification({
          title: tr('Скопировано в буфер', 'Copied to clipboard'),
          durationMs: 1000,
        });
      });
      return;
    }

    const phOpenBtn = target.closest<HTMLButtonElement>('[data-phone-open]');
    if (phOpenBtn && phOpenBtn.dataset.phoneOpen) {
      void openExternalTarget(phOpenBtn.dataset.phoneOpen).catch((err) =>
        console.error('Phone open error:', err),
      );
      return;
    }

    const phRevealBtn = target.closest<HTMLButtonElement>('[data-phone-reveal]');
    if (phRevealBtn && phRevealBtn.dataset.phoneReveal) {
      void revealShelfFile(phRevealBtn.dataset.phoneReveal).catch((err) =>
        console.error('Phone reveal error:', err),
      );
      return;
    }

    const phRemoveBtn = target.closest<HTMLButtonElement>('[data-phone-remove]');
    if (phRemoveBtn && phRemoveBtn.dataset.phoneRemove) {
      void phoneRemoveItem(phRemoveBtn.dataset.phoneRemove).then((items) => {
        phoneUi.status = { ...phoneUi.status, items };
        refreshPhoneTabSlot();
      });
      return;
    }

    // -5. Вкладка «Управление»: Wi-Fi, Bluetooth, яркость и микшер громкости приложений
    if (target.closest('#btn-ctrl-refresh')) {
      void loadControlSnapshot(false);
      return;
    }

    if (target.closest('#btn-ctrl-mixer-refresh')) {
      void pollControlLive();
      return;
    }

    const ctrlSettingsBtn = target.closest<HTMLButtonElement>('[data-ctrl-settings]');
    if (ctrlSettingsBtn && ctrlSettingsBtn.dataset.ctrlSettings) {
      event.stopPropagation();
      void openWindowsSettings(ctrlSettingsBtn.dataset.ctrlSettings).catch((err) => {
        controller.showNotification({
          title: tr('Не удалось открыть параметры', 'Failed to open Settings'),
          subtitle: String(err),
          durationMs: 2600,
        });
      });
      return;
    }

    const ctrlToggleBtn = target.closest<HTMLButtonElement>('[data-ctrl-toggle]');
    if (ctrlToggleBtn && controlUi.snapshot) {
      const kind = ctrlToggleBtn.dataset.ctrlToggle;
      if (kind === 'wifi' && !controlUi.wifiBusy) {
        const nextEnable = !controlUi.snapshot.wifi.enabled;
        controlUi.wifiBusy = true;
        refreshControlTabSlot();
        void toggleWifiRadio(nextEnable)
          .then((info) => {
            if (controlUi.snapshot) controlUi.snapshot.wifi = info;
          })
          .catch((err) => {
            controller.showNotification({
              title: tr('Ошибка Wi-Fi', 'Wi-Fi error'),
              subtitle: String(err),
              durationMs: 2800,
            });
          })
          .finally(() => {
            controlUi.wifiBusy = false;
            if (controller.getActiveTab() === 'control') refreshControlTabSlot();
          });
        return;
      }
      if (kind === 'bt' && !controlUi.btBusy) {
        const nextEnable = !controlUi.snapshot.bluetooth.enabled;
        controlUi.btBusy = true;
        refreshControlTabSlot();
        void toggleBluetoothRadio(nextEnable)
          .then((info) => {
            if (controlUi.snapshot) controlUi.snapshot.bluetooth = info;
          })
          .catch((err) => {
            controller.showNotification({
              title: tr('Ошибка Bluetooth', 'Bluetooth error'),
              subtitle: String(err),
              durationMs: 2800,
            });
          })
          .finally(() => {
            controlUi.btBusy = false;
            if (controller.getActiveTab() === 'control') refreshControlTabSlot();
          });
        return;
      }
      return;
    }

    if (target.closest('#btn-ctrl-master-mute')) {
      void toggleMute();
      return;
    }

    const appMuteBtn = target.closest<HTMLButtonElement>('[data-ctrl-app-mute]');
    if (appMuteBtn && appMuteBtn.dataset.ctrlAppMute) {
      const key = appMuteBtn.dataset.ctrlAppMute;
      void toggleAppSessionMute(key)
        .then((muted) => {
          const item = controlUi.snapshot?.sessions.find((s) => s.key === key);
          if (item) {
            item.muted = muted;
            if (controlUi.snapshot && controller.getActiveTab() === 'control') {
              patchControlLiveDom(controlUi.snapshot.load, controlUi.snapshot.sessions, false);
            } else if (controlUi.snapshot && isComposableTab(controller.getActiveTab())) {
              patchWidgetsLiveDom(tabContent, { sessions: controlUi.snapshot.sessions });
            }
          }
        })
        .catch((err) => console.error('App mute error:', err));
      return;
    }

    // -4. Вкладка «Полка»: добавление, копирование, показать в папке, удаление, очистка
    if (target.closest('#btn-shelf-add')) {
      controller.setPinnedOpen(true);
      void pickAndAddShelfFiles()
        .then((added) => {
          if (added.length > 0) {
            controller.showNotification({
              title:
                added.length === 1
                  ? tr('Файл на Полке', 'File on Shelf')
                  : tr(`На Полку добавлено: ${added.length}`, `Added to Shelf: ${added.length}`),
              subtitle: added.map((a) => a.name).join(', '),
              durationMs: 2400,
            });
          }
        })
        .finally(() => controller.setPinnedOpen(false));
      return;
    }

    if (target.closest('#btn-shelf-clear')) {
      void clearShelfItems().then((updated) => {
        latestShelf = updated;
        refreshShelfTabSlot();
      });
      return;
    }

    const shelfCopyBtn = target.closest<HTMLButtonElement>('[data-shelf-copy]');
    if (shelfCopyBtn && shelfCopyBtn.dataset.shelfCopy) {
      event.stopPropagation();
      void copyShelfFileToClipboard(shelfCopyBtn.dataset.shelfCopy)
        .then(() => {
          controller.showNotification({
            title: tr('Файл скопирован в буфер', 'File copied to clipboard'),
            subtitle: tr('Можно вставить по Ctrl+V', 'Ready to paste with Ctrl+V'),
            durationMs: 2200,
          });
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Не удалось скопировать файл', 'Failed to copy file'),
            subtitle: String(err),
            durationMs: 2600,
          });
        });
      return;
    }

    const shelfRevBtn = target.closest<HTMLButtonElement>('[data-shelf-reveal]');
    if (shelfRevBtn && shelfRevBtn.dataset.shelfReveal) {
      event.stopPropagation();
      void revealShelfFile(shelfRevBtn.dataset.shelfReveal);
      return;
    }

    const shelfRemBtn = target.closest<HTMLButtonElement>('[data-shelf-remove]');
    if (shelfRemBtn && shelfRemBtn.dataset.shelfRemove) {
      event.stopPropagation();
      void removeShelfItem(shelfRemBtn.dataset.shelfRemove).then((updated) => {
        latestShelf = updated;
        refreshShelfTabSlot();
      });
      return;
    }

    // -3. Вкладка «Заметки»: папки, заметки, форматирование, таймеры и напоминания
    if (notesUi.reminderMenuOpen && !target.closest('.notes-rem-wrap')) {
      notesUi.reminderMenuOpen = false;
      if (controller.getActiveTab() === 'notes') {
        refreshNotesTabSlot();
      }
    }

    const folderBtn = target.closest<HTMLButtonElement>('[data-note-folder]');
    if (folderBtn && folderBtn.dataset.noteFolder) {
      notesUi.activeFolderId = folderBtn.dataset.noteFolder;
      const list = getFilteredNotes(latestNotes, notesUi.activeFolderId);
      notesUi.activeNoteId = list[0]?.id ?? null;
      notesUi.reminderMenuOpen = false;
      refreshNotesTabSlot();
      return;
    }

    if (target.closest('#btn-note-add-folder')) {
      notesUi.addingFolder = !notesUi.addingFolder;
      refreshNotesTabSlot();
      if (notesUi.addingFolder) {
        window.setTimeout(() => {
          const inp = document.getElementById('note-folder-input') as HTMLInputElement | null;
          inp?.focus();
        }, 20);
      }
      return;
    }

    if (target.closest('#btn-note-folder-cancel')) {
      notesUi.addingFolder = false;
      refreshNotesTabSlot();
      return;
    }

    if (target.closest('#btn-note-folder-save')) {
      const inp = document.getElementById('note-folder-input') as HTMLInputElement | null;
      const name = inp?.value.trim() ?? '';
      if (name) {
        const id = `fld_${Date.now()}`;
        latestNotes.folders.push({ id, name });
        notesUi.activeFolderId = id;
        notesUi.activeNoteId = null;
        saveNotesImmediately();
      }
      notesUi.addingFolder = false;
      refreshNotesTabSlot();
      return;
    }

    if (target.closest('#btn-note-new') || target.closest('#btn-note-create-empty')) {
      createNewNote();
      return;
    }

    const selectNoteBtn = target.closest<HTMLButtonElement>('[data-note-select]');
    if (selectNoteBtn && selectNoteBtn.dataset.noteSelect) {
      notesUi.activeNoteId = selectNoteBtn.dataset.noteSelect;
      notesUi.reminderMenuOpen = false;
      refreshNotesTabSlot();
      return;
    }

    if (target.closest('#btn-note-pin')) {
      const cur = getActiveNote();
      if (cur) {
        cur.pinned = !cur.pinned;
        saveNotesImmediately();
        refreshNotesTabSlot();
      }
      return;
    }

    if (target.closest('#btn-note-delete')) {
      const cur = getActiveNote();
      if (cur) {
        latestNotes.notes = latestNotes.notes.filter((n) => n.id !== cur.id);
        const nextList = getFilteredNotes(latestNotes, notesUi.activeFolderId);
        notesUi.activeNoteId = nextList[0]?.id ?? null;
        saveNotesImmediately();
        refreshNotesTabSlot();
      }
      return;
    }

    const fmtBtn = target.closest<HTMLButtonElement>('[data-note-fmt]');
    if (fmtBtn && fmtBtn.dataset.noteFmt) {
      const editor = document.getElementById('note-body-editor') as HTMLElement | null;
      const cur = getActiveNote();
      if (editor && cur) {
        editor.focus();
        const fmt = fmtBtn.dataset.noteFmt;
        if (fmt === 'bold') document.execCommand('bold');
        else if (fmt === 'italic') document.execCommand('italic');
        else if (fmt === 'strike') document.execCommand('strikeThrough');
        else if (fmt === 'list') document.execCommand('insertUnorderedList');
        else if (fmt === 'heading') document.execCommand('formatBlock', false, 'h3');
        else if (fmt === 'code') {
          const sel = window.getSelection()?.toString() || tr('код', 'code');
          document.execCommand('insertHTML', false, `<code>${sel.replace(/</g, '&lt;')}</code>&nbsp;`);
        } else if (fmt === 'checklist') {
          document.execCommand(
            'insertHTML',
            false,
            `<div class="note-check-row"><input type="checkbox" class="note-check-box" /> <span>${tr('Задача', 'Task')}</span></div>`,
          );
        }
        cur.content_html = sanitizeNoteHtml(editor.innerHTML);
        cur.plain_preview = extractPlainPreview(cur.content_html);
        cur.updated_at = Math.floor(Date.now() / 1000);
        scheduleNotesSave();
      }
      return;
    }

    // Сохранение состояния клика по чекбоксу внутри заметки
    if (target instanceof HTMLInputElement && target.classList.contains('note-check-box')) {
      if (target.checked) target.setAttribute('checked', 'checked');
      else target.removeAttribute('checked');
      const editor = document.getElementById('note-body-editor');
      const cur = getActiveNote();
      if (editor && cur) {
        cur.content_html = sanitizeNoteHtml(editor.innerHTML);
        scheduleNotesSave();
      }
      return;
    }

    const tmrPresetBtn = target.closest<HTMLButtonElement>('[data-note-timer-min]');
    if (tmrPresetBtn && tmrPresetBtn.dataset.noteTimerMin) {
      const mins = Number(tmrPresetBtn.dataset.noteTimerMin);
      const cur = getActiveNote();
      const label = cur?.title?.trim() || `${tr('Таймер', 'Timer')} ${mins} ${tr('мин', 'min')}`;
      void addTimer(label, mins * 60, false);
      return;
    }

    if (target.closest('#btn-note-timer-custom')) {
      const inp = document.getElementById('note-timer-mins') as HTMLInputElement | null;
      const mins = Math.max(1, Math.min(360, Number(inp?.value || notesUi.customMinutes || '10')));
      const cur = getActiveNote();
      const label = cur?.title?.trim() || `${tr('Таймер', 'Timer')} ${mins} ${tr('мин', 'min')}`;
      void addTimer(label, mins * 60, false);
      return;
    }

    const cancelTmrBtn = target.closest<HTMLButtonElement>('[data-note-cancel-timer]');
    if (cancelTmrBtn && cancelTmrBtn.dataset.noteCancelTimer) {
      event.stopPropagation();
      void cancelTimer(cancelTmrBtn.dataset.noteCancelTimer);
      return;
    }

    if (target.closest('#btn-note-remind-toggle')) {
      notesUi.reminderMenuOpen = !notesUi.reminderMenuOpen;
      refreshNotesTabSlot();
      return;
    }

    const remPresetBtn = target.closest<HTMLButtonElement>('[data-note-remind-min]');
    if (remPresetBtn && remPresetBtn.dataset.noteRemindMin) {
      const mins = Number(remPresetBtn.dataset.noteRemindMin);
      const cur = getActiveNote();
      const label = cur?.title?.trim() || cur?.plain_preview || tr('Напоминание', 'Reminder');
      notesUi.reminderMenuOpen = false;
      void addTimer(label, mins * 60, true);
      refreshNotesTabSlot();
      return;
    }

    if (target.closest('#btn-note-remind-at')) {
      const timeInp = document.getElementById('note-remind-time-input') as HTMLInputElement | null;
      const val = timeInp?.value ?? '';
      if (/^\d{2}:\d{2}$/.test(val)) {
        const [hh, mm] = val.split(':').map(Number);
        const now = new Date();
        const at = new Date(now);
        at.setHours(hh, mm, 0, 0);
        if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
        const diffSec = Math.max(5, Math.round((at.getTime() - now.getTime()) / 1000));
        const cur = getActiveNote();
        const label = cur?.title?.trim() || cur?.plain_preview || tr(`Напоминание на ${val}`, `Reminder at ${val}`);
        notesUi.reminderMenuOpen = false;
        void addTimer(label, diffSec, true);
        refreshNotesTabSlot();
      }
      return;
    }

    // -2. Вкладка «Чат»: встроенный Gemini API (ai.google.com) и веб-провайдеры
    const addGeminiImages = (incoming: GeminiImageAttachment[]): void => {
      if (incoming.length === 0) return;
      const merged = [...chatUi.geminiPendingImages, ...incoming];
      const limited = merged.slice(0, 4);
      chatUi.geminiPendingImages = limited;
      chatUi.geminiError = null;
      refreshChatTabSlot();
      if (merged.length > 4) {
        setChatFeedback('info', tr('Максимум 4 фото за сообщение', 'Up to 4 images per message'));
      } else {
        setChatFeedback('success', `${tr('Фото прикреплено', 'Images attached')} (${limited.length})`);
      }
    };

    const sendGeminiPrompt = (): void => {
      if (chatUi.geminiStreaming) return;
      const text = chatUi.geminiDraft.trim();
      const pendingImages = [...chatUi.geminiPendingImages];
      if (!text && pendingImages.length === 0) return;

      const reqId = `gem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      chatUi.geminiError = null;
      chatUi.geminiDraft = '';
      chatUi.geminiPendingImages = [];
      const historyToSend = [
        ...chatUi.geminiMessages,
        {
          role: 'user' as const,
          text,
          ...(pendingImages.length > 0 ? { images: pendingImages } : {}),
        },
      ];
      chatUi.geminiMessages = [...historyToSend, { role: 'model' as const, text: '' }];
      chatUi.geminiStreaming = true;
      chatUi.geminiRequestId = reqId;
      refreshChatTabSlot();

      const msgBox = document.getElementById('chat-gemini-messages');
      if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;
      const inp = document.getElementById('chat-gemini-input') as HTMLTextAreaElement | null;
      inp?.focus();

      void geminiSendMessage(reqId, historyToSend, config.chat.gemini_model).catch((err) => {
        if (chatUi.geminiRequestId === reqId) {
          chatUi.geminiStreaming = false;
          chatUi.geminiRequestId = null;
          chatUi.geminiError = String(err);
          const last = chatUi.geminiMessages[chatUi.geminiMessages.length - 1];
          if (last && last.role === 'model' && !last.text) {
            chatUi.geminiMessages = chatUi.geminiMessages.slice(0, -1);
          }
          if (controller.getActiveTab() === 'chat' && chatUi.activeProviderId === GEMINI_API_PROVIDER_ID) {
            refreshChatTabSlot();
          }
        }
      });
    };

    if (target.closest('#btn-chat-open-settings')) {
      void openSettingsWindow();
      return;
    }

    if (target.closest('#btn-chat-get-key')) {
      void openExternalTarget('https://aistudio.google.com/apikey');
      return;
    }

    if (target.closest('#btn-chat-gemini-model-menu')) {
      chatUi.geminiModelMenuOpen = !chatUi.geminiModelMenuOpen;
      refreshChatTabSlot();
      return;
    }

    const gemModelBtn = target.closest<HTMLButtonElement>('[data-gemini-model]');
    if (gemModelBtn && gemModelBtn.dataset.geminiModel) {
      const model = gemModelBtn.dataset.geminiModel;
      chatUi.geminiModelMenuOpen = false;
      void updateChatConfig({ ...config.chat, gemini_model: model }).then((updated) => {
        config = updated;
        controller.updateConfig(updated);
        refreshChatTabSlot();
      });
      return;
    }

    if (chatUi.geminiModelMenuOpen && !target.closest('.chat-gemini-model-wrap')) {
      chatUi.geminiModelMenuOpen = false;
      refreshChatTabSlot();
    }

    if (target.closest('#btn-chat-copy-all')) {
      const transcript = formatGeminiTranscript(chatUi.geminiMessages);
      if (!transcript) {
        setChatFeedback('info', tr('Чат пуст', 'Chat is empty'));
        return;
      }
      void copyTextToClipboard(transcript)
        .then(() => {
          setChatFeedback('success', tr('Чат скопирован', 'Chat copied'));
        })
        .catch((err) => {
          setChatFeedback('error', String(err));
        });
      return;
    }

    if (target.closest('#btn-chat-gemini-attach')) {
      if (chatUi.geminiStreaming) return;
      controller.setPinnedOpen(true);
      void geminiPickImages()
        .then((picked) => {
          if (picked.length > 0) {
            addGeminiImages(picked);
          }
        })
        .catch((err) => {
          setChatFeedback('error', String(err));
        })
        .finally(() => {
          controller.setPinnedOpen(false);
          const inp = document.getElementById('chat-gemini-input') as HTMLTextAreaElement | null;
          inp?.focus();
        });
      return;
    }

    const gemRmImgBtn = target.closest<HTMLButtonElement>('[data-gemini-rm-img]');
    if (gemRmImgBtn && gemRmImgBtn.dataset.geminiRmImg !== undefined) {
      const idx = Number(gemRmImgBtn.dataset.geminiRmImg);
      if (!Number.isNaN(idx) && idx >= 0) {
        chatUi.geminiPendingImages = chatUi.geminiPendingImages.filter((_, i) => i !== idx);
        refreshChatTabSlot();
      }
      return;
    }

    const gemCopyBtn = target.closest<HTMLButtonElement>('[data-gemini-copy-idx]');
    if (gemCopyBtn && gemCopyBtn.dataset.geminiCopyIdx !== undefined) {
      const idx = Number(gemCopyBtn.dataset.geminiCopyIdx);
      const item = chatUi.geminiMessages[idx];
      if (item?.text) {
        void copyTextToClipboard(item.text).then(() => {
          setChatFeedback(
            'success',
            item.role === 'user'
              ? tr('Сообщение скопировано', 'Message copied')
              : tr('Ответ скопирован', 'Reply copied'),
          );
        });
      }
      return;
    }

    if (target.closest('#btn-chat-gemini-send')) {
      sendGeminiPrompt();
      return;
    }

    if (target.closest('#btn-chat-gemini-stop')) {
      chatUi.geminiStreaming = false;
      chatUi.geminiRequestId = null;
      void geminiCancelGeneration();
      refreshChatTabSlot();
      return;
    }

    const chatProvBtn = target.closest<HTMLButtonElement>('[data-chat-provider]');
    if (chatProvBtn && chatProvBtn.dataset.chatProvider) {
      const nextId = chatProvBtn.dataset.chatProvider;
      if (nextId !== chatUi.activeProviderId) {
        chatUi.activeProviderId = nextId;
        const nextChatCfg = {
          ...config.chat,
          active_provider_id: nextId,
        };
        void updateChatConfig(nextChatCfg).then((updated) => {
          config = updated;
          controller.updateConfig(updated);
        });
      }
      refreshChatTabSlot();
      window.requestAnimationFrame(() => {
        void syncActiveChatWebview();
      });
      return;
    }

    const calViewBtn = target.closest<HTMLButtonElement>('[data-cal-view]');
    if (calViewBtn && calViewBtn.dataset.calView) {
      const view = calViewBtn.dataset.calView as CalendarViewId;
      const targetUrl = buildGoogleCalendarViewUrl(view);
      void navigateChatWebview(CALENDAR_PROVIDER_ID, targetUrl).then(() => {
        const cur = chatUi.statuses[CALENDAR_PROVIDER_ID];
        chatUi.statuses[CALENDAR_PROVIDER_ID] = {
          provider_id: CALENDAR_PROVIDER_ID,
          status: cur?.status || 'loading',
          message: cur?.message || null,
          current_url: targetUrl,
        };
        refreshCalendarTabSlot();
      });
      return;
    }

    if (target.closest('#btn-cal-reload') || target.closest('#btn-cal-retry')) {
      const rect = measureCalendarHostRect();
      if (rect) {
        void reloadChatWebview(CALENDAR_PROVIDER_ID, rect).catch(() => {
          void syncActiveCalendarWebview();
        });
      }
      return;
    }

    if (target.closest('#btn-cal-open-ext') || target.closest('#btn-cal-open-ext-err')) {
      void openChatInBrowser(CALENDAR_PROVIDER_ID);
      return;
    }

    if (target.closest('#btn-chat-reload') || target.closest('#btn-chat-retry')) {
      const rect = measureChatHostRect();
      if (rect) {
        void reloadChatWebview(chatUi.activeProviderId, rect).catch((err) => {
          setChatFeedback('error', String(err));
        });
      }
      return;
    }

    if (target.closest('#btn-chat-new')) {
      if (chatUi.activeProviderId === GEMINI_API_PROVIDER_ID) {
        if (chatUi.geminiStreaming) {
          void geminiCancelGeneration();
        }
        chatUi.geminiStreaming = false;
        chatUi.geminiRequestId = null;
        chatUi.geminiMessages = [];
        chatUi.geminiPendingImages = [];
        chatUi.geminiError = null;
        refreshChatTabSlot();
        setChatFeedback('info', tr('Новый чат', 'New chat'));
        return;
      }
      const rect = measureChatHostRect();
      if (rect) {
        void newChatWebview(chatUi.activeProviderId, rect)
          .then(() => setChatFeedback('info', tr('Новый чат', 'New chat')))
          .catch((err) => setChatFeedback('error', String(err)));
      }
      return;
    }

    if (target.closest('#btn-chat-paste')) {
      if (chatUi.activeProviderId === GEMINI_API_PROVIDER_ID) {
        void (async () => {
          try {
            const clipText = await readSystemClipboardText();
            if (clipText) {
              chatUi.geminiDraft = chatUi.geminiDraft
                ? `${chatUi.geminiDraft}\n${clipText}`
                : clipText;
              refreshChatTabSlot();
              const inp = document.getElementById('chat-gemini-input') as HTMLTextAreaElement | null;
              inp?.focus();
              setChatFeedback('success', tr('Вставлено', 'Pasted'));
              return;
            }
            const clipImg = await geminiReadClipboardImage();
            if (clipImg) {
              chatUi.geminiPendingImages = [...chatUi.geminiPendingImages, clipImg].slice(0, 4);
              refreshChatTabSlot();
              const inp = document.getElementById('chat-gemini-input') as HTMLTextAreaElement | null;
              inp?.focus();
              setChatFeedback('success', tr('Фото прикреплено', 'Image attached'));
              return;
            }
            setChatFeedback('info', tr('Буфер пуст', 'Clipboard is empty'));
          } catch (err) {
            setChatFeedback('error', String(err));
          }
        })();
        return;
      }
      void pasteClipboardIntoChat(chatUi.activeProviderId)
        .then(() => setChatFeedback('success', tr('Вставлено', 'Pasted')))
        .catch((err) => setChatFeedback('error', String(err)));
      return;
    }

    if (target.closest('#btn-chat-browser') || target.closest('#btn-chat-error-browser')) {
      if (chatUi.activeProviderId === GEMINI_API_PROVIDER_ID) {
        void openExternalTarget('https://aistudio.google.com/');
        return;
      }
      void openChatInBrowser(chatUi.activeProviderId).catch((err) => {
        setChatFeedback('error', String(err));
      });
      return;
    }

    // -1. Вкладка «Текст»: перевод, языки, инструменты, OCR и нижняя панель действий
    if (textToolsUi.openLangMenu && !target.closest('.text-lang-wrap')) {
      textToolsUi.openLangMenu = null;
      if (controller.getActiveTab() === 'text') {
        refreshTextToolsTabSlot(true);
      }
    }

    const langToggleBtn = target.closest<HTMLButtonElement>('[data-lang-toggle]');
    if (langToggleBtn) {
      const kind = langToggleBtn.dataset.langToggle as 'source' | 'target';
      textToolsUi.openLangMenu = textToolsUi.openLangMenu === kind ? null : kind;
      refreshTextToolsTabSlot(false);
      return;
    }

    const langPickBtn = target.closest<HTMLButtonElement>('[data-lang-pick]');
    if (langPickBtn) {
      const kind = langPickBtn.dataset.langPick as 'source' | 'target';
      const code = langPickBtn.dataset.langCode ?? 'auto';
      if (kind === 'source') {
        textToolsUi.sourceLang = code;
      } else {
        textToolsUi.targetLang = code;
      }
      textToolsUi.openLangMenu = null;
      refreshTextToolsTabSlot(false);
      return;
    }

    if (target.closest('#btn-text-lang-swap')) {
      if (textToolsUi.sourceLang !== 'auto' && textToolsUi.targetLang !== 'auto') {
        const tmp = textToolsUi.sourceLang;
        textToolsUi.sourceLang = textToolsUi.targetLang;
        textToolsUi.targetLang = tmp;
        textToolsUi.openLangMenu = null;
        refreshTextToolsTabSlot(false);
      }
      return;
    }

    if (target.closest('#btn-text-translate')) {
      void runTextTranslation();
      return;
    }

    if (target.closest('#btn-text-voice')) {
      const area = document.getElementById('text-tools-editor') as HTMLTextAreaElement | null;
      controller.setPinnedOpen(true);
      void setWindowFocusable(true).then(() => {
        area?.focus();
        void startVoiceTyping(false);
      });
      setTextToolsStatus({ kind: 'info', message: tr('Голосовой ввод Windows (Win+H) запущен — диктуйте', 'Windows voice typing (Win+H) started — speak now') }, 3600);
      window.setTimeout(() => controller.setPinnedOpen(false), 1800);
      return;
    }

    if (target.closest('#btn-text-ocr')) {
      void handleActionTileClick('ocr');
      return;
    }

    if (target.closest('#btn-text-undo')) {
      undoLastTextAction();
      return;
    }

    const transformBtn = target.closest<HTMLButtonElement>('[data-text-transform]');
    if (transformBtn) {
      const id = transformBtn.dataset.textTransform as TextTransformId | undefined;
      if (id) {
        const res = applyTextTransform(id, textToolsUi.text);
        if (!res.ok) {
          setTextToolsStatus({ kind: 'error', message: res.message }, 4500);
        } else if (res.changed) {
          applyEditorTextChange(res.text, { kind: 'success', message: res.message }, true, 3200);
        } else {
          setTextToolsStatus({ kind: 'info', message: res.message }, 2400);
        }
      }
      return;
    }

    if (target.closest('#btn-text-copy')) {
      if (!textToolsUi.text) return;
      void copyTextToClipboard(textToolsUi.text)
        .then(() => {
          setTextToolsStatus({ kind: 'success', message: tr('Результат скопирован в буфер', 'Result copied to clipboard') }, 2600);
        })
        .catch((err) => {
          setTextToolsStatus({ kind: 'error', message: String(err) }, 3600);
        });
      return;
    }

    if (target.closest('#btn-text-paste-from')) {
      void readSystemClipboardText()
        .then((clipText) => {
          if (!clipText) {
            setTextToolsStatus({ kind: 'info', message: tr('В буфере обмена нет текста', 'No text in clipboard') }, 2600);
            return;
          }
          applyEditorTextChange(
            clipText,
            { kind: 'info', message: tr('Вставлено из буфера обмена', 'Pasted from clipboard') },
            true,
            2600,
          );
        })
        .catch((err) => {
          setTextToolsStatus({ kind: 'error', message: String(err) }, 3600);
        });
      return;
    }

    if (target.closest('#btn-text-clear')) {
      if (!textToolsUi.text) return;
      applyEditorTextChange('', { kind: 'info', message: tr('Поле очищено', 'Cleared') }, true, 2400);
      return;
    }

    if (target.closest('#btn-text-paste-window')) {
      if (!textToolsUi.text) return;
      const area = document.getElementById('text-tools-editor') as HTMLTextAreaElement | null;
      area?.blur();
      void setWindowFocusable(false);
      void pasteTextToPreviousWindow(textToolsUi.text)
        .then(() => {
          setTextToolsStatus({ kind: 'success', message: tr('Вставлено в предыдущее окно', 'Pasted into previous window') }, 2600);
        })
        .catch((err) => {
          setTextToolsStatus({ kind: 'error', message: `${tr('Не удалось вставить', 'Failed to paste')}: ${err}` }, 3600);
        });
      return;
    }

    // 0. Буфер обмена: поиск, настройки уведомлений, очистка, закрепление, удаление, вставка
    if (target.closest('#btn-clipboard-search-clear')) {
      clipboardUi.query = '';
      refreshClipboardTabSlot(true);
      return;
    }

    if (target.closest('#btn-clipboard-notif-toggle')) {
      const nextClipboardCfg = {
        ...config.clipboard,
        show_copy_notification: !config.clipboard.show_copy_notification,
      };
      void updateClipboardConfig(nextClipboardCfg).then((updated) => {
        config = updated;
        controller.updateConfig(updated);
        refreshClipboardTabSlot();
      });
      return;
    }

    if (target.closest('#btn-clipboard-clear')) {
      void clearClipboardHistory(false).then((updated) => {
        latestClipboard = updated;
        refreshClipboardTabSlot();
      });
      return;
    }

    const clipOpenBtn = target.closest<HTMLButtonElement>('[data-clipboard-open]');
    if (clipOpenBtn) {
      event.stopPropagation();
      const filePath = clipOpenBtn.dataset.clipboardOpen;
      if (filePath) {
        void openExternalTarget(filePath).catch((err) => {
          controller.showNotification({
            title: tr('Не удалось открыть запись', 'Failed to open item'),
            subtitle: String(err),
            durationMs: 2600,
          });
        });
      }
      return;
    }

    const clipPinBtn = target.closest<HTMLButtonElement>('[data-clipboard-pin]');
    if (clipPinBtn) {
      event.stopPropagation();
      const id = clipPinBtn.dataset.clipboardPin;
      if (id) {
        void togglePinClipboardItem(id).then((updated) => {
          latestClipboard = updated;
          refreshClipboardTabSlot();
        });
      }
      return;
    }

    const clipDelBtn = target.closest<HTMLButtonElement>('[data-clipboard-delete]');
    if (clipDelBtn) {
      event.stopPropagation();
      const id = clipDelBtn.dataset.clipboardDelete;
      if (id) {
        void deleteClipboardItem(id).then((updated) => {
          latestClipboard = updated;
          refreshClipboardTabSlot();
        });
      }
      return;
    }

    const clipCard = target.closest<HTMLElement>('[data-clipboard-id]');
    if (clipCard) {
      const id = clipCard.dataset.clipboardId;
      if (id) {
        void pasteClipboardItem(id).catch((err) => {
          controller.showNotification({
            title: tr('Не удалось вставить', 'Failed to paste'),
            subtitle: String(err),
            durationMs: 2600,
          });
        });
      }
      return;
    }

    // 1. Погода: выбор города, авто по IP и обновление
    if (target.closest('#btn-weather-city-toggle') || target.closest('#btn-weather-city-search-icon')) {
      if (weatherUi.cityPickerOpen) {
        closeCityPicker();
      } else {
        openCityPicker();
      }
      return;
    }

    if (target.closest('#btn-weather-city-close')) {
      closeCityPicker();
      return;
    }

    if (target.closest('#btn-weather-refresh')) {
      const btn = target.closest<HTMLElement>('#btn-weather-refresh');
      btn?.classList.add('is-spinning');
      void refreshWeather().finally(() => {
        window.setTimeout(() => btn?.classList.remove('is-spinning'), 600);
      });
      return;
    }

    if (target.closest('#btn-weather-auto-ip')) {
      const nextWeatherCfg = {
        ...config.weather,
        auto_location: true,
      };
      closeCityPicker();
      void updateWeatherConfig(nextWeatherCfg).then((updated) => {
        config = updated;
        controller.updateConfig(updated);
      });
      return;
    }

    const cityBtn = target.closest<HTMLButtonElement>('[data-city-idx]');
    if (cityBtn) {
      const idx = Number(cityBtn.dataset.cityIdx ?? '-1');
      const city = weatherUi.searchResults[idx];
      if (city) {
        const nextWeatherCfg = {
          ...config.weather,
          auto_location: false,
          manual_city: city.name,
          manual_lat: city.latitude,
          manual_lon: city.longitude,
        };
        weatherUi.searchQuery = '';
        weatherUi.searchResults = [];
        closeCityPicker();
        void updateWeatherConfig(nextWeatherCfg).then((updated) => {
          config = updated;
          controller.updateConfig(updated);
        });
      }
      return;
    }

    // 2. Кнопка «+» добавления ярлыка (общий или тематический док)
    const customDockAdd = target.closest<HTMLButtonElement>('[data-custom-dock-add]');
    if (customDockAdd && customDockAdd.dataset.customDockAdd) {
      const dockWidgetId = customDockAdd.dataset.customDockAdd;
      controller.setPinnedOpen(true);
      void pickCustomShortcutEntry()
        .then((added) => {
          if (added) {
            void updateCustomDockItems(dockWidgetId, (items) =>
              items.some((s) => s.path.toLowerCase() === added.path.toLowerCase())
                ? items
                : [...items, added],
            );
          }
        })
        .finally(() => {
          controller.setPinnedOpen(false);
        });
      return;
    }

    if (target.closest('#btn-add-shortcut')) {
      controller.setPinnedOpen(true);
      void pickAndAddShortcut()
        .then((added) => {
          if (added) {
            controller.showNotification({
              title: tr('Ярлык добавлен', 'Shortcut added'),
              subtitle: added.name,
              durationMs: 2400,
            });
          }
        })
        .finally(() => {
          controller.setPinnedOpen(false);
        });
      return;
    }

    // 3. Плитки-действия на «Главной»
    const actionBtn = target.closest<HTMLButtonElement>('[data-action-tile]');
    if (actionBtn) {
      const tileId = actionBtn.dataset.actionTile as ActionTileId | undefined;
      if (tileId) {
        void handleActionTileClick(tileId);
      }
      return;
    }

    // 3b. Действия виджетов на «Главной» и своих вкладках
    if (target.closest('#btn-wg-open-settings')) {
      void openSettingsWindow();
      return;
    }

    const wgMediaBtn = target.closest<HTMLButtonElement>('[data-wg-media]');
    if (wgMediaBtn && wgMediaBtn.dataset.wgMedia) {
      const act = wgMediaBtn.dataset.wgMedia;
      if (act === 'play') void mediaPlayPause();
      else if (act === 'next') void mediaNext();
      else if (act === 'prev') void mediaPrev();
      else if (act === 'mute') void toggleMute();
      return;
    }

    if (target.closest('[data-wg-weather-refresh]')) {
      void refreshWeather();
      return;
    }

    const wgGotoTab = target.closest<HTMLButtonElement>('[data-wg-goto-tab]');
    if (wgGotoTab && wgGotoTab.dataset.wgGotoTab) {
      controller.setActiveTab(wgGotoTab.dataset.wgGotoTab as TabId);
      return;
    }

    const wgOpenNoteBtn = target.closest<HTMLButtonElement>('[data-wg-open-note]');
    if (wgOpenNoteBtn && wgOpenNoteBtn.dataset.wgOpenNote) {
      notesUi.activeNoteId = wgOpenNoteBtn.dataset.wgOpenNote;
      controller.setActiveTab('notes');
      return;
    }

    const wgAppendBtn = target.closest<HTMLButtonElement>('[data-wg-note-append-btn]');
    if (wgAppendBtn && wgAppendBtn.dataset.wgNoteAppendBtn) {
      const noteId = wgAppendBtn.dataset.wgNoteAppendBtn;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-note-append-input="${CSS.escape(noteId)}"]`,
      );
      const line = (inp?.value || '').trim();
      const note = latestNotes.notes.find((n) => n.id === noteId);
      if (line && note) {
        const safeLine = line
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        note.content_html = `${note.content_html || ''}<div>${safeLine}</div>`;
        note.plain_preview = extractPlainPreview(note.content_html);
        note.updated_at = Math.floor(Date.now() / 1000);
        saveNotesImmediately();
        if (inp) inp.value = '';
        if (isComposableTab(controller.getActiveTab())) {
          renderTabContent(controller.getActiveTab());
        }
      }
      return;
    }

    const wgTimerMin = target.closest<HTMLButtonElement>('[data-wg-timer-min]');
    if (wgTimerMin && wgTimerMin.dataset.wgTimerMin) {
      const mins = Number(wgTimerMin.dataset.wgTimerMin);
      if (mins > 0) {
        void addTimer(`${tr('Таймер', 'Timer')} ${mins} ${tr('мин', 'min')}`, mins * 60, false);
      }
      return;
    }

    const wgTimerCustom = target.closest<HTMLButtonElement>('[data-wg-timer-custom]');
    if (wgTimerCustom && wgTimerCustom.dataset.wgTimerCustom) {
      const wid = wgTimerCustom.dataset.wgTimerCustom;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-timer-input="${CSS.escape(wid)}"]`,
      );
      const mins = Math.max(1, Math.min(360, Number(inp?.value || '15')));
      void addTimer(`${tr('Таймер', 'Timer')} ${mins} ${tr('мин', 'min')}`, mins * 60, false);
      return;
    }

    const wgOpenPath = target.closest<HTMLButtonElement>('[data-wg-open-path]');
    if (wgOpenPath && wgOpenPath.dataset.wgOpenPath) {
      void openExternalTarget(wgOpenPath.dataset.wgOpenPath);
      return;
    }

    // 3c. Виджеты этапа 2: To-Do, Привычки, До даты, Отдых глаз 20-20-20, Счётчики, Рулетка
    const todoToggle = target.closest<HTMLButtonElement>('[data-wg-todo-toggle]');
    if (todoToggle && todoToggle.dataset.wgTodoToggle) {
      const [wid, itemId] = todoToggle.dataset.wgTodoToggle.split(':');
      if (wid && itemId) {
        mutateWidgetData(wid, (w) => {
          const items = getTodosFromWidget(w).map((it) =>
            it.id === itemId ? { ...it, done: !it.done } : it,
          );
          w.settings = { ...(w.settings || {}), items };
        });
      }
      return;
    }

    const todoDel = target.closest<HTMLButtonElement>('[data-wg-todo-del]');
    if (todoDel && todoDel.dataset.wgTodoDel) {
      const [wid, itemId] = todoDel.dataset.wgTodoDel.split(':');
      if (wid && itemId) {
        mutateWidgetData(wid, (w) => {
          const items = getTodosFromWidget(w).filter((it) => it.id !== itemId);
          w.settings = { ...(w.settings || {}), items };
        });
      }
      return;
    }

    const todoClear = target.closest<HTMLButtonElement>('[data-wg-todo-clear]');
    if (todoClear && todoClear.dataset.wgTodoClear) {
      const wid = todoClear.dataset.wgTodoClear;
      mutateWidgetData(wid, (w) => {
        const items = getTodosFromWidget(w).filter((it) => !it.done);
        w.settings = { ...(w.settings || {}), items };
      });
      return;
    }

    const todoAdd = target.closest<HTMLButtonElement>('[data-wg-todo-add]');
    if (todoAdd && todoAdd.dataset.wgTodoAdd) {
      const wid = todoAdd.dataset.wgTodoAdd;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-todo-input="${CSS.escape(wid)}"]`,
      );
      const text = (inp?.value || '').trim();
      if (text) {
        const hadFocus = document.activeElement === inp;
        mutateWidgetData(wid, (w) => {
          const items = [
            ...getTodosFromWidget(w),
            {
              id: `td-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
              text,
              done: false,
            },
          ];
          w.settings = { ...(w.settings || {}), items };
        });
        if (hadFocus) {
          tabContent
            .querySelector<HTMLInputElement>(`[data-wg-todo-input="${CSS.escape(wid)}"]`)
            ?.focus();
        }
      }
      return;
    }

    const habitToggle = target.closest<HTMLButtonElement>('[data-wg-habit-toggle]');
    if (habitToggle && habitToggle.dataset.wgHabitToggle) {
      const [wid, habitId] = habitToggle.dataset.wgHabitToggle.split(':');
      if (wid && habitId) {
        const today = getLocalTodayIso();
        const yesterday = getLocalYesterdayIso();
        mutateWidgetData(wid, (w) => {
          const habits = getHabitsFromWidget(w).map((h) => {
            if (h.id !== habitId) return h;
            if (h.last_done === today) {
              return {
                ...h,
                streak: Math.max(0, h.streak - 1),
                last_done: h.streak > 1 ? yesterday : '',
              };
            }
            return {
              ...h,
              streak: h.last_done === yesterday ? h.streak + 1 : 1,
              last_done: today,
            };
          });
          w.settings = { ...(w.settings || {}), habits };
        });
      }
      return;
    }

    const habitDel = target.closest<HTMLButtonElement>('[data-wg-habit-del]');
    if (habitDel && habitDel.dataset.wgHabitDel) {
      const [wid, habitId] = habitDel.dataset.wgHabitDel.split(':');
      if (wid && habitId) {
        mutateWidgetData(wid, (w) => {
          const habits = getHabitsFromWidget(w).filter((h) => h.id !== habitId);
          w.settings = { ...(w.settings || {}), habits };
        });
      }
      return;
    }

    const habitAdd = target.closest<HTMLButtonElement>('[data-wg-habit-add]');
    if (habitAdd && habitAdd.dataset.wgHabitAdd) {
      const wid = habitAdd.dataset.wgHabitAdd;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-habit-input="${CSS.escape(wid)}"]`,
      );
      const name = (inp?.value || '').trim();
      if (name) {
        const hadFocus = document.activeElement === inp;
        mutateWidgetData(wid, (w) => {
          const habits = [
            ...getHabitsFromWidget(w),
            {
              id: `hb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
              name,
              streak: 0,
              last_done: '',
            },
          ];
          w.settings = { ...(w.settings || {}), habits };
        });
        if (hadFocus) {
          tabContent
            .querySelector<HTMLInputElement>(`[data-wg-habit-input="${CSS.escape(wid)}"]`)
            ?.focus();
        }
      }
      return;
    }

    const cdEdit = target.closest<HTMLButtonElement>('[data-wg-cd-edit]');
    if (cdEdit && cdEdit.dataset.wgCdEdit) {
      const wid = cdEdit.dataset.wgCdEdit;
      const found = findWidgetInTabs(wid);
      if (found) {
        countdownEditingIds.add(wid);
        patchSingleWidgetCard(tabContent, found.widget, buildWidgetsContext());
        void setWindowFocusable(true).then(() => {
          tabContent
            .querySelector<HTMLInputElement>(`[data-wg-cd-label-input="${CSS.escape(wid)}"]`)
            ?.focus();
        });
      }
      return;
    }

    const cdCancel = target.closest<HTMLButtonElement>('[data-wg-cd-cancel]');
    if (cdCancel && cdCancel.dataset.wgCdCancel) {
      const wid = cdCancel.dataset.wgCdCancel;
      countdownEditingIds.delete(wid);
      void setWindowFocusable(false);
      const found = findWidgetInTabs(wid);
      if (found) {
        patchSingleWidgetCard(tabContent, found.widget, buildWidgetsContext());
      }
      return;
    }

    const cdSave = target.closest<HTMLButtonElement>('[data-wg-cd-save]');
    if (cdSave && cdSave.dataset.wgCdSave) {
      const wid = cdSave.dataset.wgCdSave;
      const labelInp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-cd-label-input="${CSS.escape(wid)}"]`,
      );
      const dateInp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-cd-date-input="${CSS.escape(wid)}"]`,
      );
      const label = (labelInp?.value || '').trim();
      const targetDate = (dateInp?.value || '').trim();
      countdownEditingIds.delete(wid);
      void setWindowFocusable(false);
      mutateWidgetData(wid, (w) => {
        w.settings = {
          ...(w.settings || {}),
          ...(label ? { label } : {}),
          ...(targetDate ? { target_date: targetDate } : {}),
        };
      });
      return;
    }

    const eyeToggle = target.closest<HTMLButtonElement>('[data-wg-eye-toggle]');
    if (eyeToggle && eyeToggle.dataset.wgEyeToggle) {
      const wid = eyeToggle.dataset.wgEyeToggle;
      const found = findWidgetInTabs(wid);
      if (found) {
        const st = getOrInitEyeBreak(found.widget);
        st.running = !st.running;
        syncEyeBreakTicker();
        patchSingleWidgetCard(tabContent, found.widget, buildWidgetsContext());
      }
      return;
    }

    const eyeReset = target.closest<HTMLButtonElement>('[data-wg-eye-reset]');
    if (eyeReset && eyeReset.dataset.wgEyeReset) {
      const wid = eyeReset.dataset.wgEyeReset;
      const found = findWidgetInTabs(wid);
      if (found) {
        const st = getOrInitEyeBreak(found.widget);
        st.running = false;
        st.phase = 'work';
        st.remainingSec = st.workMin * 60;
        syncEyeBreakTicker();
        patchSingleWidgetCard(tabContent, found.widget, buildWidgetsContext());
      }
      return;
    }

    const eyeMins = target.closest<HTMLButtonElement>('[data-wg-eye-mins]');
    if (eyeMins && eyeMins.dataset.wgEyeMins) {
      const [wid, rawMins] = eyeMins.dataset.wgEyeMins.split(':');
      const mins = Number(rawMins);
      const found = wid ? findWidgetInTabs(wid) : null;
      if (found && mins > 0) {
        const st = getOrInitEyeBreak(found.widget);
        st.workMin = mins;
        st.running = false;
        st.phase = 'work';
        st.remainingSec = mins * 60;
        syncEyeBreakTicker();
        mutateWidgetData(wid, (w) => {
          w.settings = { ...(w.settings || {}), work_min: mins };
        });
      }
      return;
    }

    const tallyStep = target.closest<HTMLButtonElement>('[data-wg-tally-step]');
    if (tallyStep && tallyStep.dataset.wgTallyStep) {
      const [wid, cid, rawDelta] = tallyStep.dataset.wgTallyStep.split(':');
      const delta = Number(rawDelta || '0');
      if (wid && cid && delta !== 0) {
        mutateWidgetData(wid, (w) => {
          const counters = getTalliesFromWidget(w).map((c) =>
            c.id === cid ? { ...c, value: Math.max(0, c.value + delta) } : c,
          );
          w.settings = { ...(w.settings || {}), counters };
        });
      }
      return;
    }

    const tallyReset = target.closest<HTMLButtonElement>('[data-wg-tally-reset]');
    if (tallyReset && tallyReset.dataset.wgTallyReset) {
      const [wid, cid] = tallyReset.dataset.wgTallyReset.split(':');
      if (wid && cid) {
        mutateWidgetData(wid, (w) => {
          const counters = getTalliesFromWidget(w).map((c) =>
            c.id === cid ? { ...c, value: 0 } : c,
          );
          w.settings = { ...(w.settings || {}), counters };
        });
      }
      return;
    }

    const tallyDel = target.closest<HTMLButtonElement>('[data-wg-tally-del]');
    if (tallyDel && tallyDel.dataset.wgTallyDel) {
      const [wid, cid] = tallyDel.dataset.wgTallyDel.split(':');
      if (wid && cid) {
        mutateWidgetData(wid, (w) => {
          const counters = getTalliesFromWidget(w).filter((c) => c.id !== cid);
          w.settings = { ...(w.settings || {}), counters };
        });
      }
      return;
    }

    const tallyAdd = target.closest<HTMLButtonElement>('[data-wg-tally-add]');
    if (tallyAdd && tallyAdd.dataset.wgTallyAdd) {
      const wid = tallyAdd.dataset.wgTallyAdd;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-tally-input="${CSS.escape(wid)}"]`,
      );
      const name = (inp?.value || '').trim();
      if (name) {
        const hadFocus = document.activeElement === inp;
        mutateWidgetData(wid, (w) => {
          const counters = [
            ...getTalliesFromWidget(w),
            {
              id: `tl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
              name,
              value: 0,
            },
          ];
          w.settings = { ...(w.settings || {}), counters };
        });
        if (hadFocus) {
          tabContent
            .querySelector<HTMLInputElement>(`[data-wg-tally-input="${CSS.escape(wid)}"]`)
            ?.focus();
        }
      }
      return;
    }

    const randCoin = target.closest<HTMLButtonElement>('[data-wg-rand-coin]');
    if (randCoin && randCoin.dataset.wgRandCoin) {
      const wid = randCoin.dataset.wgRandCoin;
      const found = findWidgetInTabs(wid);
      if (found) {
        randomResults.set(wid, {
          kindLabel: tr('Монетка', 'Coin'),
          result: Math.random() < 0.5 ? tr('Орёл', 'Heads') : tr('Решка', 'Tails'),
        });
        patchSingleWidgetCard(tabContent, found.widget, buildWidgetsContext());
      }
      return;
    }

    const randDice = target.closest<HTMLButtonElement>('[data-wg-rand-dice]');
    if (randDice && randDice.dataset.wgRandDice) {
      const [wid, rawSides] = randDice.dataset.wgRandDice.split(':');
      const sides = Math.max(2, Number(rawSides || '6'));
      const found = wid ? findWidgetInTabs(wid) : null;
      if (found) {
        randomResults.set(wid, {
          kindLabel: `d${sides}`,
          result: String(1 + Math.floor(Math.random() * sides)),
        });
        patchSingleWidgetCard(tabContent, found.widget, buildWidgetsContext());
      }
      return;
    }

    const randList = target.closest<HTMLButtonElement>('[data-wg-rand-list]');
    if (randList && randList.dataset.wgRandList) {
      const wid = randList.dataset.wgRandList;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-rand-options="${CSS.escape(wid)}"]`,
      );
      const found = findWidgetInTabs(wid);
      if (found) {
        const raw =
          inp?.value ??
          (typeof found.widget.settings?.options === 'string' ? found.widget.settings.options : '');
        const items = raw
          .split(/[,;\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (items.length > 0) {
          const picked = items[Math.floor(Math.random() * items.length)];
          randomResults.set(wid, { kindLabel: tr('Выбор', 'Pick'), result: picked });
          if (inp && inp.value !== found.widget.settings?.options) {
            mutateWidgetData(wid, (w) => {
              w.settings = { ...(w.settings || {}), options: raw };
            });
          } else {
            patchSingleWidgetCard(tabContent, found.widget, buildWidgetsContext());
          }
        }
      }
      return;
    }

    // 3d. Системные виджеты этапа 3 (процессы, питание, очистка, аудиовыходы, GPU, порты)
    const procSortBtn = target.closest<HTMLButtonElement>('[data-wg-proc-sort]');
    if (procSortBtn && procSortBtn.dataset.wgProcSort) {
      systemWidgets.procSortBy = procSortBtn.dataset.wgProcSort === 'ram' ? 'ram' : 'cpu';
      patchWidgetsByKind('top_processes');
      void widgetsGetTopProcesses(systemWidgets.procSortBy)
        .then((list) => {
          systemWidgets.processes = list;
          patchWidgetsByKind('top_processes');
        })
        .catch(() => {});
      return;
    }

    if (target.closest('[data-wg-proc-refresh]')) {
      void widgetsGetTopProcesses(systemWidgets.procSortBy)
        .then((list) => {
          systemWidgets.processes = list;
          patchWidgetsByKind('top_processes');
        })
        .catch(() => {});
      return;
    }

    const killBtn = target.closest<HTMLButtonElement>('[data-wg-kill-pid]');
    if (killBtn && killBtn.dataset.wgKillPid) {
      const pid = Number(killBtn.dataset.wgKillPid);
      if (pid > 0) {
        if (systemWidgets.confirmKillPid !== pid) {
          systemWidgets.confirmKillPid = pid;
          if (confirmKillTimer !== null) window.clearTimeout(confirmKillTimer);
          confirmKillTimer = window.setTimeout(() => {
            confirmKillTimer = null;
            systemWidgets.confirmKillPid = null;
            patchWidgetsByKind('top_processes');
            patchWidgetsByKind('local_ports');
          }, 3000);
          patchWidgetsByKind('top_processes');
          patchWidgetsByKind('local_ports');
        } else {
          if (confirmKillTimer !== null) {
            window.clearTimeout(confirmKillTimer);
            confirmKillTimer = null;
          }
          systemWidgets.confirmKillPid = null;
          void widgetsKillProcess(pid)
            .then(async () => {
              controller.showNotification({
                title: tr('Процесс завершён', 'Process terminated'),
                subtitle: `PID ${pid}`,
                durationMs: 1800,
              });
              const [procs, ports] = await Promise.all([
                activeTabHasKind(['top_processes'])
                  ? widgetsGetTopProcesses(systemWidgets.procSortBy).catch(() => systemWidgets.processes)
                  : Promise.resolve(systemWidgets.processes),
                activeTabHasKind(['local_ports'])
                  ? widgetsGetLocalPorts().catch(() => systemWidgets.localPorts)
                  : Promise.resolve(systemWidgets.localPorts),
              ]);
              systemWidgets.processes = procs;
              systemWidgets.localPorts = ports;
              patchWidgetsByKind('top_processes');
              patchWidgetsByKind('local_ports');
            })
            .catch((err) => {
              controller.showNotification({
                title: tr('Не удалось завершить процесс', 'Failed to terminate process'),
                subtitle: String(err),
                durationMs: 2600,
              });
              patchWidgetsByKind('top_processes');
              patchWidgetsByKind('local_ports');
            });
        }
      }
      return;
    }

    const powerModeBtn = target.closest<HTMLButtonElement>('[data-wg-power-mode]');
    if (powerModeBtn && powerModeBtn.dataset.wgPowerMode) {
      const mode = powerModeBtn.dataset.wgPowerMode;
      systemWidgets.powerSelectedMode =
        mode === 'shutdown' || mode === 'reboot' ? mode : 'sleep';
      patchWidgetsByKind('power_timer');
      return;
    }

    const powerPresetBtn = target.closest<HTMLButtonElement>('[data-wg-power-preset]');
    if (powerPresetBtn && powerPresetBtn.dataset.wgPowerPreset) {
      const [, rawMins] = powerPresetBtn.dataset.wgPowerPreset.split(':');
      const mins = Math.max(1, Number(rawMins || '30'));
      void widgetsStartPowerTimer(systemWidgets.powerSelectedMode, mins)
        .then((st) => {
          systemWidgets.powerStatus = st;
          syncSystemWidgetsTicker();
          patchWidgetsByKind('power_timer');
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Ошибка таймера ПК', 'Power timer error'),
            subtitle: String(err),
            durationMs: 2400,
          });
        });
      return;
    }

    const powerStartBtn = target.closest<HTMLButtonElement>('[data-wg-power-start]');
    if (powerStartBtn && powerStartBtn.dataset.wgPowerStart) {
      const wid = powerStartBtn.dataset.wgPowerStart;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-power-mins="${CSS.escape(wid)}"]`,
      );
      const mins = Math.max(1, Math.min(720, Math.round(Number(inp?.value || systemWidgets.powerCustomMins || '30'))));
      systemWidgets.powerCustomMins = String(mins);
      void setWindowFocusable(false);
      void widgetsStartPowerTimer(systemWidgets.powerSelectedMode, mins)
        .then((st) => {
          systemWidgets.powerStatus = st;
          syncSystemWidgetsTicker();
          patchWidgetsByKind('power_timer');
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Ошибка таймера ПК', 'Power timer error'),
            subtitle: String(err),
            durationMs: 2400,
          });
        });
      return;
    }

    if (target.closest('[data-wg-power-cancel]')) {
      void widgetsCancelPowerTimer()
        .then((st) => {
          systemWidgets.powerStatus = st;
          syncSystemWidgetsTicker();
          patchWidgetsByKind('power_timer');
        })
        .catch(() => {});
      return;
    }

    if (target.closest('[data-wg-cleanup-refresh]')) {
      systemWidgets.cleanupBusy = 'scan';
      patchWidgetsByKind('cleanup_tool');
      void widgetsGetCleanupStats()
        .then((stats) => {
          systemWidgets.cleanupStats = stats;
        })
        .finally(() => {
          systemWidgets.cleanupBusy = null;
          patchWidgetsByKind('cleanup_tool');
        });
      return;
    }

    if (target.closest('[data-wg-empty-bin]')) {
      systemWidgets.cleanupBusy = 'bin';
      patchWidgetsByKind('cleanup_tool');
      void widgetsEmptyRecycleBin()
        .then((stats) => {
          systemWidgets.cleanupStats = stats;
          controller.showNotification({
            title: tr('Корзина очищена', 'Recycle Bin emptied'),
            subtitle: tr('Все удалённые файлы окончательно стёрты', 'All deleted files have been permanently removed'),
            durationMs: 2000,
          });
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Не удалось очистить корзину', 'Failed to empty Recycle Bin'),
            subtitle: String(err),
            durationMs: 2600,
          });
        })
        .finally(() => {
          systemWidgets.cleanupBusy = null;
          patchWidgetsByKind('cleanup_tool');
        });
      return;
    }

    if (target.closest('[data-wg-clean-temp]')) {
      systemWidgets.cleanupBusy = 'temp';
      patchWidgetsByKind('cleanup_tool');
      void widgetsCleanTempFiles()
        .then(([res, stats]) => {
          systemWidgets.cleanupStats = stats;
          controller.showNotification({
            title: tr('Temp очищен', 'Temp files cleaned'),
            subtitle: `${tr('Освобождено', 'Freed')} ${formatBytesCompact(res.freed_bytes)}${res.skipped_count > 0 ? ` (${tr('занято', 'in use')}: ${res.skipped_count})` : ''}`,
            durationMs: 2400,
          });
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Ошибка очистки Temp', 'Temp cleanup error'),
            subtitle: String(err),
            durationMs: 2600,
          });
        })
        .finally(() => {
          systemWidgets.cleanupBusy = null;
          patchWidgetsByKind('cleanup_tool');
        });
      return;
    }

    if (target.closest('[data-wg-audio-refresh]')) {
      void widgetsListAudioOutputs()
        .then((devs) => {
          systemWidgets.audioOutputs = devs;
          patchWidgetsByKind('audio_outputs');
        })
        .catch(() => {});
      return;
    }

    const audioSetBtn = target.closest<HTMLButtonElement>('[data-wg-audio-set]');
    if (audioSetBtn && audioSetBtn.dataset.wgAudioSet) {
      const devId = audioSetBtn.dataset.wgAudioSet;
      void widgetsSetAudioOutput(devId)
        .then(async (devs) => {
          systemWidgets.audioOutputs = devs;
          patchWidgetsByKind('audio_outputs');
          const active = devs.find((d) => d.is_default);
          if (active) {
            controller.showNotification({
              title: tr('Аудиовыход переключён', 'Audio output switched'),
              subtitle: active.name,
              durationMs: 1800,
            });
          }
          latestVolume = await getVolume().catch(() => latestVolume);
          updateVolumeDom(latestVolume);
          updateControlMasterVolumeDom(latestVolume);
          if (activeTabHasKind(['volume_mixer'])) {
            void loadControlSnapshot(false);
          }
        })
        .catch((err) => {
          controller.showNotification({
            title: tr('Не удалось переключить аудио', 'Failed to switch audio output'),
            subtitle: String(err),
            durationMs: 2500,
          });
        });
      return;
    }

    if (target.closest('[data-wg-gpu-refresh]')) {
      void widgetsGetGpuStatus()
        .then((gpu) => {
          systemWidgets.gpuStatus = gpu;
          patchWidgetsByKind('gpu_status');
        })
        .catch(() => {});
      return;
    }

    if (target.closest('[data-wg-ports-refresh]')) {
      void widgetsGetLocalPorts()
        .then((ports) => {
          systemWidgets.localPorts = ports;
          patchWidgetsByKind('local_ports');
        })
        .catch(() => {});
      return;
    }

    // 3e. Виджеты этапа 4 (валюта/крипта, генератор, макросы, эмбиент, закладки, Steam)
    if (target.closest('[data-wg-fx-refresh]')) {
      void refreshCurrencyData(true);
      return;
    }

    const genModeBtn = target.closest<HTMLButtonElement>('[data-wg-gen-mode]');
    if (genModeBtn && genModeBtn.dataset.wgGenMode) {
      const m = genModeBtn.dataset.wgGenMode as 'pass' | 'uuid' | 'hex';
      extraWidgets.genMode = m;
      extraWidgets.genValue = generateRandomSecret(
        extraWidgets.genMode,
        extraWidgets.genLength,
        extraWidgets.genIncludeSymbols,
      );
      patchWidgetsByKind('pass_uuid_gen');
      return;
    }

    const genLenBtn = target.closest<HTMLButtonElement>('[data-wg-gen-len]');
    if (genLenBtn && genLenBtn.dataset.wgGenLen) {
      extraWidgets.genLength = Number(genLenBtn.dataset.wgGenLen || '16');
      extraWidgets.genValue = generateRandomSecret(
        extraWidgets.genMode,
        extraWidgets.genLength,
        extraWidgets.genIncludeSymbols,
      );
      patchWidgetsByKind('pass_uuid_gen');
      return;
    }

    if (target.closest('[data-wg-gen-sym]')) {
      extraWidgets.genIncludeSymbols = !extraWidgets.genIncludeSymbols;
      extraWidgets.genValue = generateRandomSecret(
        extraWidgets.genMode,
        extraWidgets.genLength,
        extraWidgets.genIncludeSymbols,
      );
      patchWidgetsByKind('pass_uuid_gen');
      return;
    }

    if (target.closest('[data-wg-gen-next]')) {
      extraWidgets.genValue = generateRandomSecret(
        extraWidgets.genMode,
        extraWidgets.genLength,
        extraWidgets.genIncludeSymbols,
      );
      patchWidgetsByKind('pass_uuid_gen');
      return;
    }

    if (target.closest('[data-wg-gen-copy]')) {
      void copyTextToClipboard(extraWidgets.genValue)
        .then(() => {
          controller.showNotification({
            title: tr('Скопировано в буфер', 'Copied to clipboard'),
            subtitle:
              extraWidgets.genMode === 'uuid'
                ? tr('UUID v4 скопирован', 'UUID v4 copied')
                : tr('Секрет скопирован', 'Secret copied'),
            durationMs: 1400,
          });
        })
        .catch(() => {});
      return;
    }

    const macroRunBtn = target.closest<HTMLButtonElement>('[data-wg-macro-run]');
    if (macroRunBtn && macroRunBtn.dataset.wgMacroRun) {
      const [wid, mid] = macroRunBtn.dataset.wgMacroRun.split(':');
      const found = wid ? findWidgetInTabs(wid) : null;
      const macro = found ? getMacrosFromWidget(found.widget).find((m) => m.id === mid) : null;
      if (macro && extraWidgets.macroBusyId === null) {
        extraWidgets.macroBusyId = macro.id;
        patchWidgetsByKind('shell_macros');
        void widgetsRunMacro(macro.command, macro.shell === 'cmd' ? 'cmd' : 'powershell')
          .then((res) => {
            controller.showNotification({
              title: res.ok
                ? `${tr('Макрос', 'Macro')} «${macro.name}»`
                : `${tr('Ошибка', 'Error')} «${macro.name}»`,
              subtitle: res.output,
              durationMs: 2600,
            });
          })
          .catch((err) => {
            controller.showNotification({
              title: tr('Ошибка выполнения макроса', 'Macro execution error'),
              subtitle: String(err),
              durationMs: 2600,
            });
          })
          .finally(() => {
            extraWidgets.macroBusyId = null;
            patchWidgetsByKind('shell_macros');
          });
      }
      return;
    }

    const macroDelBtn = target.closest<HTMLButtonElement>('[data-wg-macro-del]');
    if (macroDelBtn && macroDelBtn.dataset.wgMacroDel) {
      const [wid, mid] = macroDelBtn.dataset.wgMacroDel.split(':');
      if (wid && mid) {
        mutateWidgetData(wid, (w) => {
          const macros = getMacrosFromWidget(w).filter((m) => m.id !== mid);
          w.settings = { ...(w.settings || {}), macros };
        });
      }
      return;
    }

    const macroAddBtn = target.closest<HTMLButtonElement>('[data-wg-macro-add]');
    if (macroAddBtn && macroAddBtn.dataset.wgMacroAdd) {
      const wid = macroAddBtn.dataset.wgMacroAdd;
      const nameInp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-macro-name="${CSS.escape(wid)}"]`,
      );
      const cmdInp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-macro-cmd="${CSS.escape(wid)}"]`,
      );
      const cmd = (cmdInp?.value || '').trim();
      const rawName = (nameInp?.value || '').trim();
      if (cmd) {
        const title = rawName || (cmd.length > 20 ? `${cmd.slice(0, 19)}…` : cmd);
        mutateWidgetData(wid, (w) => {
          const macros = [
            ...getMacrosFromWidget(w),
            {
              id: `mc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
              name: title,
              command: cmd,
              shell: 'powershell' as const,
            },
          ];
          w.settings = { ...(w.settings || {}), macros };
        });
      }
      return;
    }

    const ambToggleBtn = target.closest<HTMLButtonElement>('[data-wg-ambient-toggle]');
    if (ambToggleBtn && ambToggleBtn.dataset.wgAmbientToggle) {
      const id = ambToggleBtn.dataset.wgAmbientToggle as AmbientTrackId;
      if (extraWidgets.ambientTracks.has(id)) {
        extraWidgets.ambientTracks.delete(id);
      } else {
        extraWidgets.ambientTracks.add(id);
      }
      ambientEngine.sync(extraWidgets.ambientTracks, extraWidgets.ambientVolume);
      patchWidgetsByKind('ambient_noise');
      return;
    }

    if (target.closest('[data-wg-ambient-stop]')) {
      extraWidgets.ambientTracks.clear();
      ambientEngine.sync(extraWidgets.ambientTracks, extraWidgets.ambientVolume);
      patchWidgetsByKind('ambient_noise');
      return;
    }

    const bmDelBtn = target.closest<HTMLButtonElement>('[data-wg-bm-del]');
    if (bmDelBtn && bmDelBtn.dataset.wgBmDel) {
      const [wid, bid] = bmDelBtn.dataset.wgBmDel.split(':');
      if (wid && bid) {
        mutateWidgetData(wid, (w) => {
          const bookmarks = getBookmarksFromWidget(w).filter((b) => b.id !== bid);
          w.settings = { ...(w.settings || {}), bookmarks };
        });
      }
      return;
    }

    const bmAddBtn = target.closest<HTMLButtonElement>('[data-wg-bm-add]');
    if (bmAddBtn && bmAddBtn.dataset.wgBmAdd) {
      const wid = bmAddBtn.dataset.wgBmAdd;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-bm-url="${CSS.escape(wid)}"]`,
      );
      const raw = (inp?.value || '').trim();
      if (raw) {
        let customTitle = '';
        let rawUrl = raw;
        const colonIdx = raw.indexOf(':');
        if (colonIdx > 0 && !raw.startsWith('http://') && !raw.startsWith('https://')) {
          customTitle = raw.slice(0, colonIdx).trim();
          rawUrl = raw.slice(colonIdx + 1).trim();
        }
        if (rawUrl) {
          const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
          let fallbackTitle = rawUrl;
          try {
            fallbackTitle = new URL(normalizedUrl).hostname.replace(/^www\./, '');
          } catch {
            // оставляем как есть
          }
          mutateWidgetData(wid, (w) => {
            const bookmarks = [
              ...getBookmarksFromWidget(w),
              {
                id: `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                title: customTitle || fallbackTitle,
                url: normalizedUrl,
              },
            ];
            w.settings = { ...(w.settings || {}), bookmarks };
          });
        }
      }
      return;
    }

    if (target.closest('[data-wg-steam-refresh]')) {
      void widgetsGetSteamHub()
        .then((hub) => {
          extraWidgets.steamHub = hub;
          patchWidgetsByKind('steam_hub');
        })
        .catch(() => {});
      return;
    }

    // 4. Управление плеером и громкостью
    if (target.closest('#btn-media-play')) {
      void mediaPlayPause();
      return;
    }
    if (target.closest('#btn-media-next')) {
      void mediaNext();
      return;
    }
    if (target.closest('#btn-media-prev')) {
      void mediaPrev();
      return;
    }
    if (target.closest('#btn-volume-mute')) {
      void toggleMute();
      return;
    }

    const bar = target.closest<HTMLElement>('#player-progress-bar');
    if (bar && bar.dataset.canSeek === '1') {
      const durationMs = Number(bar.dataset.durationMs || '0');
      if (durationMs > 0) {
        const rect = bar.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        void mediaSeek(ratio * durationMs);
      }
    }
  });

  // Ввод текста в поиске города, поиске по буферу, редакторе текста, заметках и полях виджетов
  const isFocusableTabField = (el: HTMLElement): boolean =>
    el.classList.contains('widget-focus-input') ||
    el.id === 'clipboard-search' ||
    el.id === 'text-tools-editor' ||
    el.id === 'note-title-input' ||
    el.id === 'note-body-editor' ||
    el.id === 'note-folder-input' ||
    el.id === 'note-timer-mins' ||
    el.id === 'note-remind-time-input' ||
    el.id === 'phone-text-input' ||
    el.id === 'chat-gemini-input';

  tabContent.addEventListener('focusin', (event) => {
    const el = event.target as HTMLElement;
    if (isFocusableTabField(el)) {
      void setWindowFocusable(true);
    }
  });

  tabContent.addEventListener('focusout', (event) => {
    const el = event.target as HTMLElement;
    if (isFocusableTabField(el)) {
      window.setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        if (!active || !isFocusableTabField(active)) {
          void setWindowFocusable(false);
        }
      }, 20);
    }
  });

  tabContent.addEventListener('keydown', (event) => {
    const el = event.target as HTMLElement;

    const noteAppendId = el.dataset.wgNoteAppendInput;
    if (noteAppendId && event.key === 'Enter') {
      event.preventDefault();
      tabContent
        .querySelector<HTMLButtonElement>(`[data-wg-note-append-btn="${CSS.escape(noteAppendId)}"]`)
        ?.click();
      return;
    }

    if (el.dataset.wgTodoInput && event.key === 'Enter') {
      event.preventDefault();
      tabContent
        .querySelector<HTMLButtonElement>(`[data-wg-todo-add="${CSS.escape(el.dataset.wgTodoInput)}"]`)
        ?.click();
      return;
    }

    if (el.dataset.wgHabitInput && event.key === 'Enter') {
      event.preventDefault();
      tabContent
        .querySelector<HTMLButtonElement>(`[data-wg-habit-add="${CSS.escape(el.dataset.wgHabitInput)}"]`)
        ?.click();
      return;
    }

    if (el.dataset.wgTallyInput && event.key === 'Enter') {
      event.preventDefault();
      tabContent
        .querySelector<HTMLButtonElement>(`[data-wg-tally-add="${CSS.escape(el.dataset.wgTallyInput)}"]`)
        ?.click();
      return;
    }

    if ((el.dataset.wgCdLabelInput || el.dataset.wgCdDateInput) && event.key === 'Enter') {
      event.preventDefault();
      const wid = el.dataset.wgCdLabelInput || el.dataset.wgCdDateInput || '';
      tabContent
        .querySelector<HTMLButtonElement>(`[data-wg-cd-save="${CSS.escape(wid)}"]`)
        ?.click();
      return;
    }

    if (el.dataset.wgRandOptions && event.key === 'Enter') {
      event.preventDefault();
      tabContent
        .querySelector<HTMLButtonElement>(`[data-wg-rand-list="${CSS.escape(el.dataset.wgRandOptions)}"]`)
        ?.click();
      return;
    }

    if (el.dataset.wgPowerMins && event.key === 'Enter') {
      event.preventDefault();
      tabContent
        .querySelector<HTMLButtonElement>(`[data-wg-power-start="${CSS.escape(el.dataset.wgPowerMins)}"]`)
        ?.click();
      return;
    }

    if (el.dataset.wgMacroCmd && event.key === 'Enter') {
      event.preventDefault();
      tabContent
        .querySelector<HTMLButtonElement>(`[data-wg-macro-add="${CSS.escape(el.dataset.wgMacroCmd)}"]`)
        ?.click();
      return;
    }

    if (el.dataset.wgBmUrl && event.key === 'Enter') {
      event.preventDefault();
      tabContent
        .querySelector<HTMLButtonElement>(`[data-wg-bm-add="${CSS.escape(el.dataset.wgBmUrl)}"]`)
        ?.click();
      return;
    }

    if (el.id === 'phone-text-input' && event.key === 'Enter') {
      event.preventDefault();
      document.getElementById('btn-phone-send-text')?.click();
      return;
    }

    if (el.id === 'chat-gemini-input' && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      document.getElementById('btn-chat-gemini-send')?.click();
      return;
    }

    if (el.id === 'note-folder-input') {
      if (event.key === 'Enter') {
        event.preventDefault();
        document.getElementById('btn-note-folder-save')?.click();
      } else if (event.key === 'Escape') {
        notesUi.addingFolder = false;
        refreshNotesTabSlot();
      }
      return;
    }

    if (el.id === 'text-tools-editor') {
      if (event.key === 'Escape' && textToolsUi.openLangMenu) {
        event.preventDefault();
        textToolsUi.openLangMenu = null;
        refreshTextToolsTabSlot(true);
        return;
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.code === 'KeyZ' &&
        textToolsUi.lastProgrammaticText !== null &&
        textToolsUi.text === textToolsUi.lastProgrammaticText &&
        textToolsUi.undoStack.length > 0
      ) {
        event.preventDefault();
        undoLastTextAction();
        return;
      }
      return;
    }
  });

  tabContent.addEventListener('paste', (event) => {
    const el = event.target as HTMLElement;
    if (el.id !== 'chat-gemini-input' || chatUi.geminiStreaming) return;
    const items = event.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it.kind === 'file' && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length === 0) return;

    event.preventDefault();
    void Promise.all(
      imageFiles.slice(0, 4).map(
        (file) =>
          new Promise<GeminiImageAttachment | null>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
              const res = typeof reader.result === 'string' ? reader.result : '';
              const match = res.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
              if (match) {
                resolve({
                  mime_type: match[1],
                  data_base64: match[2],
                  name: file.name || 'clipboard.png',
                });
              } else {
                resolve(null);
              }
            };
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          }),
      ),
    ).then((loaded) => {
      const valid = loaded.filter((x): x is GeminiImageAttachment => x !== null);
      if (valid.length === 0) return;
      chatUi.geminiPendingImages = [...chatUi.geminiPendingImages, ...valid].slice(0, 4);
      refreshChatTabSlot();
      const inp = document.getElementById('chat-gemini-input') as HTMLTextAreaElement | null;
      inp?.focus();
      setChatFeedback('success', `${tr('Фото прикреплено', 'Images attached')} (${chatUi.geminiPendingImages.length})`);
    });
  });

  tabContent.addEventListener('input', (event) => {
    const el = event.target as HTMLElement;

    if (el.id === 'phone-text-input') {
      phoneUi.draftText = (el as HTMLInputElement).value;
      return;
    }

    if (el.id === 'chat-gemini-input') {
      chatUi.geminiDraft = (el as HTMLTextAreaElement).value;
      return;
    }

    if (el.dataset.wgPowerMins) {
      systemWidgets.powerCustomMins = (el as HTMLInputElement).value;
      return;
    }

    const ambSlider = el.closest<HTMLInputElement>('[data-wg-ambient-vol]');
    if (ambSlider) {
      const val = Math.max(0, Math.min(100, Number(ambSlider.value)));
      extraWidgets.ambientVolume = val;
      ambSlider.style.setProperty('--pct', `${val}%`);
      tabContent.querySelectorAll<HTMLElement>('[data-wg-ambient-pct]').forEach((h) => {
        h.textContent = `${val}%`;
      });
      if (extraWidgets.ambientTracks.size > 0) {
        ambientEngine.sync(extraWidgets.ambientTracks, val);
      }
      return;
    }

    if (el.id === 'note-timer-mins') {
      notesUi.customMinutes = (el as HTMLInputElement).value;
      return;
    }

    if (el.id === 'note-title-input') {
      const cur = getActiveNote();
      if (cur) {
        cur.title = (el as HTMLInputElement).value;
        cur.updated_at = Math.floor(Date.now() / 1000);
        const listTitle = document.querySelector(
          `[data-note-select="${cur.id}"] .notes-item-title`,
        );
        if (listTitle) listTitle.textContent = cur.title || tr('Без названия', 'Untitled');
        scheduleNotesSave();
      }
      return;
    }

    if (el.id === 'note-body-editor') {
      const cur = getActiveNote();
      if (cur) {
        cur.content_html = sanitizeNoteHtml(el.innerHTML);
        cur.plain_preview = extractPlainPreview(cur.content_html);
        cur.updated_at = Math.floor(Date.now() / 1000);
        const listPrev = document.querySelector(
          `[data-note-select="${cur.id}"] .notes-item-preview`,
        );
        if (listPrev) listPrev.textContent = cur.plain_preview || tr('Пустая заметка', 'Empty note');
        scheduleNotesSave();
      }
      return;
    }

    const textEditor = el.closest<HTMLTextAreaElement>('#text-tools-editor');
    if (textEditor) {
      textToolsUi.text = textEditor.value;
      textToolsUi.lastProgrammaticText = null;

      const statsEl = document.getElementById('text-tools-stats');
      if (statsEl) {
        statsEl.textContent = formatTextStatsLabel(textToolsUi.text);
      }

      const empty = textToolsUi.text.length === 0;
      const copyBtn = document.getElementById('btn-text-copy') as HTMLButtonElement | null;
      const clearBtn = document.getElementById('btn-text-clear') as HTMLButtonElement | null;
      const pasteWinBtn = document.getElementById('btn-text-paste-window') as HTMLButtonElement | null;
      if (copyBtn) copyBtn.disabled = empty;
      if (clearBtn) clearBtn.disabled = empty;
      if (pasteWinBtn) pasteWinBtn.disabled = empty;
      return;
    }

    const clipSearch = el.closest<HTMLInputElement>('#clipboard-search');
    if (clipSearch) {
      clipboardUi.query = clipSearch.value;
      refreshClipboardTabSlot(true);
      return;
    }

    const cityInput = el.closest<HTMLInputElement>('#weather-city-input');
    if (cityInput) {
      weatherUi.searchQuery = cityInput.value;
      if (citySearchTimer !== null) {
        window.clearTimeout(citySearchTimer);
      }
      const query = weatherUi.searchQuery.trim();
      if (query.length < 2) {
        weatherUi.searching = false;
        weatherUi.searchResults = [];
        refreshWeatherTabSlot(true);
        return;
      }

      weatherUi.searching = true;
      refreshWeatherTabSlot(true);
      citySearchTimer = window.setTimeout(() => {
        citySearchTimer = null;
        void searchWeatherCities(query)
          .then((res) => {
            if (weatherUi.searchQuery.trim() === query) {
              weatherUi.searchResults = res;
            }
          })
          .catch(() => {
            weatherUi.searchResults = [];
          })
          .finally(() => {
            weatherUi.searching = false;
            if (weatherUi.cityPickerOpen && controller.getActiveTab() === 'weather') {
              refreshWeatherTabSlot(true);
            }
          });
      }, 320);
      return;
    }

    const slider = el.closest<HTMLInputElement>('#volume-slider');
    if (slider) {
      const level = Number(slider.value);
      const pctEl = document.getElementById('volume-pct');
      if (pctEl) pctEl.textContent = `${level}%`;
      void setVolume(level);
      return;
    }

    const ctrlMasterSlider = el.closest<HTMLInputElement>('#ctrl-master-slider');
    if (ctrlMasterSlider) {
      const level = Number(ctrlMasterSlider.value);
      ctrlMasterSlider.style.setProperty('--pct', `${level}%`);
      const pctEl = document.getElementById('ctrl-master-pct');
      if (pctEl) pctEl.textContent = `${level}%`;
      tabContent.querySelectorAll<HTMLElement>('[data-wg-master-pct]').forEach((h) => {
        h.textContent = `${level}%`;
      });
      void setVolume(level);
      return;
    }

    const brightSlider = el.closest<HTMLInputElement>('[data-ctrl-bright-id]');
    if (brightSlider && brightSlider.dataset.ctrlBrightId) {
      const monId = brightSlider.dataset.ctrlBrightId;
      const val = Number(brightSlider.value);
      brightSlider.style.setProperty('--pct', `${val}%`);
      const mon = controlUi.snapshot?.monitors.find((m) => m.id === monId);
      if (mon) mon.brightness = val;
      const valEl = tabContent.querySelector<HTMLElement>(
        `[data-ctrl-bright-val="${CSS.escape(monId)}"]`,
      );
      if (valEl) valEl.textContent = `${val}%`;

      const prevTimer = controlBrightnessTimers.get(monId);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      controlBrightnessTimers.set(
        monId,
        window.setTimeout(() => {
          controlBrightnessTimers.delete(monId);
          void setMonitorBrightness(monId, val).catch((err) =>
            console.error('Brightness error:', err),
          );
        }, 70),
      );
      return;
    }

    const appVolSlider = el.closest<HTMLInputElement>('[data-ctrl-app-vol]');
    if (appVolSlider && appVolSlider.dataset.ctrlAppVol) {
      const key = appVolSlider.dataset.ctrlAppVol;
      const val = Number(appVolSlider.value);
      appVolSlider.style.setProperty('--pct', `${val}%`);
      const item = controlUi.snapshot?.sessions.find((s) => s.key === key);
      if (item) {
        item.volume = val;
        if (val > 0) item.muted = false;
      }
      const pctEl = tabContent.querySelector<HTMLElement>(
        `[data-ctrl-app-pct="${CSS.escape(key)}"]`,
      );
      if (pctEl) pctEl.textContent = `${val}%`;

      const prevTimer = controlAppVolTimers.get(key);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      controlAppVolTimers.set(
        key,
        window.setTimeout(() => {
          controlAppVolTimers.delete(key);
          void setAppSessionVolume(key, val).catch((err) =>
            console.error('App volume error:', err),
          );
        }, 45),
      );
      return;
    }
  });

  tabContent.addEventListener('change', (event) => {
    const el = event.target as HTMLElement;

    const brightSlider = el.closest<HTMLInputElement>('[data-ctrl-bright-id]');
    if (brightSlider && brightSlider.dataset.ctrlBrightId) {
      const monId = brightSlider.dataset.ctrlBrightId;
      const val = Number(brightSlider.value);
      const prevTimer = controlBrightnessTimers.get(monId);
      if (prevTimer !== undefined) {
        window.clearTimeout(prevTimer);
        controlBrightnessTimers.delete(monId);
      }
      void setMonitorBrightness(monId, val).catch((err) => {
        controller.showNotification({
          title: tr('Не удалось изменить яркость', 'Failed to change brightness'),
          subtitle: String(err),
          durationMs: 2600,
        });
      });
      return;
    }

    const appVolSlider = el.closest<HTMLInputElement>('[data-ctrl-app-vol]');
    if (appVolSlider && appVolSlider.dataset.ctrlAppVol) {
      const key = appVolSlider.dataset.ctrlAppVol;
      const val = Number(appVolSlider.value);
      const prevTimer = controlAppVolTimers.get(key);
      if (prevTimer !== undefined) {
        window.clearTimeout(prevTimer);
        controlAppVolTimers.delete(key);
      }
      void setAppSessionVolume(key, val).catch((err) =>
        console.error('App volume commit error:', err),
      );
      return;
    }

    const randOptionsInp = el.closest<HTMLInputElement>('[data-wg-rand-options]');
    if (randOptionsInp && randOptionsInp.dataset.wgRandOptions) {
      const wid = randOptionsInp.dataset.wgRandOptions;
      const nextOpts = randOptionsInp.value.trim();
      mutateWidgetData(
        wid,
        (w) => {
          w.settings = { ...(w.settings || {}), options: nextOpts };
        },
        { patchDom: false },
      );
    }
  });

  // Обновление часов раз в 15 секунд
  const updateClock = (): void => {
    const next = formatTime();
    tabsClock.textContent = next;
    if (next !== currentTimeStr) {
      currentTimeStr = next;
      refreshIdlePill();
    }
  };
  tabsClock.textContent = currentTimeStr;
  window.setInterval(updateClock, 15_000);

  // Первичная отрисовка
  const initialVisibleTabs = getVisibleTabs(config.tabs);
  if (!initialVisibleTabs.some((t) => t.id === controller.getActiveTab())) {
    controller.setActiveTab(initialVisibleTabs[0].id);
  }
  refreshIdlePill();
  renderTabsHeader(controller.getActiveTab());
  renderTabContent(controller.getActiveTab());
  syncPillCurrencyScheduler();

  if (latestMedia.active) {
    renderCompactPlayer(compactSlot, latestMedia, currentPalette);
    void loadLyricsForCurrentTrack(latestMedia);
  }

  await listenConfigUpdated(async (updatedCfg) => {
    const langChanged = setLang(updatedCfg.language);
    config = updatedCfg;
    applyVisualConfig(updatedCfg);
    applySeasonalMode(updatedCfg.seasonal_mode);
    if (langChanged) {
      if (recStopHeaderBtn) {
        recStopHeaderBtn.title = tr('Остановить запись экрана и сохранить MP4', 'Stop screen recording and save MP4');
      }
      if (recCancelHeaderBtn) {
        recCancelHeaderBtn.title = tr('Отменить запись без сохранения', 'Cancel recording without saving');
      }
      if (openAgentsBtn) {
        openAgentsBtn.title = tr('ИИ-агенты (Antigravity и OpenCode)', 'AI Agents (Antigravity & OpenCode)');
      }
      if (openSettingsBtn) {
        openSettingsBtn.title = tr('Настройки Win Island', 'Win Island Settings');
      }
      if (collapseIslandBtn) {
        collapseIslandBtn.title = tr('Свернуть остров', 'Collapse island');
      }
    }
    syncInteractionDataset(updatedCfg);
    {
      const g = controller.getCurrentGeometry();
      updateSkinTopForFrame(g.x, g.y, g.width, g.radius);
    }
    if (!updatedCfg.music_pulse) {
      applyMusicPulseVisual(0, 0);
    }
    controller.updateConfig(updatedCfg);

    if (
      updatedCfg.chat.active_provider_id !== GEMINI_API_PROVIDER_ID &&
      chatUi.activeProviderId !== GEMINI_API_PROVIDER_ID &&
      !updatedCfg.chat.providers.some((p) => p.id === chatUi.activeProviderId) &&
      updatedCfg.chat.providers.length > 0
    ) {
      chatUi.activeProviderId = updatedCfg.chat.providers[0].id;
    }

    const visTabs = getVisibleTabs(updatedCfg.tabs);
    if (!visTabs.some((t) => t.id === controller.getActiveTab()) && controller.getActiveTab() !== 'agents') {
      controller.setActiveTab(visTabs[0].id);
    }
    if (!visTabs.some((t) => t.id === 'chat') && !visTabs.some((t) => t.id === 'calendar')) {
      void hideChatWebviews();
    }
    renderTabsHeader(controller.getActiveTab());

    latestStats = await getSystemStats();
    syncPillLyricsTicker();
    syncPillCurrencyScheduler();
    refreshIdlePill();
    {
      const active = controller.getActiveTab();
      const nextSig = JSON.stringify(updatedCfg.tabs || {});
      const tabsChanged = nextSig !== lastTabsLayoutSig;
      lastTabsLayoutSig = nextSig;

      if (isComposableTab(active) && (tabsChanged || langChanged)) {
        renderTabContent(active);
        if (
          controller.getState() === 'expanded' &&
          activeTabHasKind(['pc_monitor', 'volume_mixer'])
        ) {
          void loadControlSnapshot(false);
        }
      } else if (controller.getState() === 'expanded') {
        if (active === 'clipboard') refreshClipboardTabSlot();
        else if (active === 'weather') refreshWeatherTabSlot();
        else if (active === 'chat') refreshChatTabSlot();
        else if (active === 'calendar') refreshCalendarTabSlot();
        else if (langChanged) renderTabContent(active);
      }
    }
  });

  await listenRecordingState((rec) => {
    latestRecording = rec;
    refreshRecordingUi();
  });

  await listenTimersUpdated((timers) => {
    latestTimers = timers;
    refreshIdlePill();
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'notes') {
      const activeEl = document.activeElement as HTMLElement | null;
      const typingInNotes =
        activeEl?.id === 'note-body-editor' ||
        activeEl?.id === 'note-title-input' ||
        activeEl?.id === 'note-folder-input';
      if (!typingInNotes) {
        refreshNotesTabSlot();
      }
    } else if (isComposableTab(controller.getActiveTab()) && activeTabHasKind(['quick_timers'])) {
      patchQuickTimersWidgets(tabContent, timers);
    }
  });

  await listenShelfUpdated((items) => {
    latestShelf = items;
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'shelf') {
      refreshShelfTabSlot();
    }
  });

  await listenShelfAdded((names) => {
    if (names.length > 0) {
      controller.showNotification({
        title:
          names.length === 1
            ? tr('Файл на Полке', 'File on Shelf')
            : tr(`На Полке: +${names.length} файлов`, `Added to Shelf: +${names.length}`),
        subtitle: names.join(', '),
        durationMs: 2600,
      });
    }
  });

  await listenTimerFired((payload) => {
    controller.showNotification({
      title: payload.is_reminder ? tr('Напоминание', 'Reminder') : tr('Таймер завершён', 'Timer finished'),
      subtitle: payload.label,
      actionLabel: tr('Ок', 'OK'),
      onAction: () => {},
      durationMs: 7000,
    });
  });

  await listenChatStatus((payload) => {
    chatUi.statuses[payload.provider_id] = payload;
    if (controller.getState() === 'expanded') {
      if (payload.provider_id === CALENDAR_PROVIDER_ID && controller.getActiveTab() === 'calendar') {
        refreshCalendarTabSlot();
      } else if (controller.getActiveTab() === 'chat') {
        refreshChatTabSlot();
      }
    }
  });

  await listenGeminiChunk((payload) => {
    if (payload.request_id !== chatUi.geminiRequestId) return;
    if (payload.delta) {
      const last = chatUi.geminiMessages[chatUi.geminiMessages.length - 1];
      if (last && last.role === 'model') {
        last.text += payload.delta;
      } else {
        chatUi.geminiMessages.push({ role: 'model', text: payload.delta });
      }
      const box = document.getElementById('chat-gemini-messages');
      if (box) {
        box.innerHTML = renderGeminiMessagesHtml(chatUi);
        box.scrollTop = box.scrollHeight;
      }
    }
    if (payload.done) {
      chatUi.geminiStreaming = false;
      chatUi.geminiRequestId = null;
      if (payload.error) {
        chatUi.geminiError = payload.error;
        const last = chatUi.geminiMessages[chatUi.geminiMessages.length - 1];
        if (last && last.role === 'model' && !last.text) {
          chatUi.geminiMessages = chatUi.geminiMessages.slice(0, -1);
        }
      }
      if (controller.getActiveTab() === 'chat' && chatUi.activeProviderId === GEMINI_API_PROVIDER_ID) {
        const area = document.getElementById('chat-gemini-input') as HTMLTextAreaElement | null;
        const hadFocus = area !== null && document.activeElement === area;
        refreshChatTabSlot();
        const box = document.getElementById('chat-gemini-messages');
        if (box) box.scrollTop = box.scrollHeight;
        if (hadFocus) {
          (document.getElementById('chat-gemini-input') as HTMLTextAreaElement | null)?.focus();
        }
      }
    }
  });

  await listenWeatherUpdate((weather) => {
    latestWeather = weather;
    refreshIdlePill();
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'weather') {
      refreshWeatherTabSlot(true);
    } else if (isComposableTab(controller.getActiveTab()) && activeTabHasKind(['weather_mini'])) {
      patchWeatherMiniWidgets(
        tabContent,
        latestWeather,
        getVisibleTabs(config.tabs).some((t) => t.id === 'weather'),
      );
    }
  });

  await listenClipboardUpdated((entries) => {
    latestClipboard = entries;
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'clipboard') {
      refreshClipboardTabSlot(true);
    }
  });

  await listenClipboardCopied((payload) => {
    if (config.pill.show_copied_badge) {
      copiedBadgeActive = true;
      refreshIdlePill();
      if (copiedBadgeTimer !== null) window.clearTimeout(copiedBadgeTimer);
      copiedBadgeTimer = window.setTimeout(() => {
        copiedBadgeTimer = null;
        copiedBadgeActive = false;
        refreshIdlePill();
      }, 1000);
    }

    if (config.clipboard.show_copy_notification) {
      controller.showNotification({
        title: `${tr('Скопировано', 'Copied')}: ${payload.preview}`,
        subtitle:
          payload.kind === 'link'
            ? tr('Ссылка сохранена в историю', 'Link saved to history')
            : payload.kind === 'image'
              ? tr('Изображение сохранено в буфер', 'Image saved to clipboard')
              : undefined,
        durationMs: 1000,
      });
    }
  });

  // При появлении или смене приложения с активным микрофоном показывает его имя в пилюле на 1.5 сек
  const updateMicAppBadge = (payload: PillIndicatorsPayload): void => {
    const nextKey =
      config.pill.show_privacy && payload.privacy.mic_active
        ? payload.privacy.mic_apps.join(', ') || tr('Микрофон', 'Microphone')
        : '';
    if (!nextKey) {
      prevMicAppsKey = '';
      micAppLabel = null;
      if (micAppTimer !== null) {
        window.clearTimeout(micAppTimer);
        micAppTimer = null;
      }
      return;
    }
    if (nextKey !== prevMicAppsKey) {
      prevMicAppsKey = nextKey;
      micAppLabel = nextKey;
      if (micAppTimer !== null) window.clearTimeout(micAppTimer);
      micAppTimer = window.setTimeout(() => {
        micAppTimer = null;
        micAppLabel = null;
        refreshIdlePill();
      }, 1500);
    }
  };

  latestIndicators = await getPillIndicators().catch(() => EMPTY_INDICATORS);
  updateMicAppBadge(latestIndicators);
  refreshIdlePill();

  await listenIndicatorsUpdate((payload) => {
    latestIndicators = payload;
    updateMicAppBadge(payload);
    refreshIdlePill();
  });

  await listenWinNotification((payload) => {
    if (!config.pill.show_win_notifications) return;
    if (controller.getState() !== 'expanded') {
      unreadWinNotifs = Math.min(99, unreadWinNotifs + 1);
      refreshIdlePill();
    }
    controller.showNotification({
      title: payload.title || tr('Уведомление Windows', 'Windows Notification'),
      subtitle: payload.body || undefined,
      durationMs: 3800,
    });
  });

  await listenPhoneUpdated((items) => {
    phoneUi.status = { ...phoneUi.status, items };
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'phone') {
      refreshPhoneTabSlot();
    }
  });

  await listenPhoneReceived((payload) => {
    if (payload.kind === 'photo' || payload.kind === 'file') {
      const fpath = payload.file_path;
      controller.showNotification({
        title: payload.kind === 'photo' ? tr('Фото с телефона', 'Photo from phone') : tr('Файл с телефона', 'File from phone'),
        subtitle: payload.name,
        actionLabel: fpath ? tr('Открыть', 'Open') : undefined,
        onAction: fpath
          ? () => {
              controller.suppressExpand(1200);
              void openExternalTarget(fpath);
            }
          : undefined,
        durationMs: 5200,
      });
    } else if (payload.text) {
      const textVal = payload.text;
      const isLink = payload.kind === 'link';
      controller.showNotification({
        title: isLink ? tr('Ссылка с телефона', 'Link from phone') : tr('Текст с телефона', 'Text from phone'),
        subtitle: textVal.length > 54 ? `${textVal.slice(0, 53)}…` : textVal,
        actionLabel: isLink ? tr('Открыть', 'Open') : tr('Копировать', 'Copy'),
        onAction: () => {
          controller.suppressExpand(1200);
          if (isLink) {
            void openExternalTarget(textVal);
          } else {
            void phoneCopyText(textVal);
          }
        },
        durationMs: 5200,
      });
    }
  });

  await listenScreenshotToast((payload) => {
    const openPath = payload.open_path;
    controller.showNotification({
      title: payload.title,
      subtitle: payload.subtitle ?? undefined,
      actionLabel: openPath ? tr('Открыть', 'Open') : undefined,
      onAction: openPath
        ? () => {
            controller.suppressExpand(1200);
            void openExternalTarget(openPath).catch((err) => {
              console.error('Failed to open saved screenshot:', err);
            });
          }
        : undefined,
      durationMs: openPath ? 5500 : 3000,
    });
  });

  await listenOcrResult((payload) => {
    if (!payload.text) {
      controller.showNotification({
        title: tr('Текст не распознан', 'No text recognized'),
        subtitle: tr('Попробуйте выделить более чёткую область', 'Try selecting a clearer region'),
        durationMs: 2600,
      });
      return;
    }
    const recognized = payload.text;
    const oneLine = recognized.replace(/\s+/g, ' ').trim();
    const preview = oneLine.length > 52 ? `${oneLine.slice(0, 51)}…` : oneLine;

    controller.showNotification({
      title: tr('Текст распознан, в буфере', 'Text recognized & copied'),
      subtitle: preview,
      actionLabel: tr('Перевести', 'Translate'),
      onAction: () => {
        if (textToolsUi.text && textToolsUi.text !== recognized) {
          pushTextUndoSnapshot(textToolsUi.text);
        }
        textToolsUi.text = recognized;
        textToolsUi.lastProgrammaticText = recognized;
        textToolsUi.openLangMenu = null;

        if (controller.getActiveTab() === 'text') {
          refreshTextToolsTabSlot(false);
        } else {
          controller.setActiveTab('text');
        }
        controller.setPinnedOpen(true);
        window.setTimeout(() => controller.setPinnedOpen(false), 1400);
        void runTextTranslation();
      },
      durationMs: 5200,
    });
  });

  await listenQrResult((payload) => {
    if (!payload.text) {
      controller.showNotification({
        title: tr('QR-код не найден', 'QR code not found'),
        subtitle: tr('Выделите область вокруг кода плотнее', 'Select a tighter region around the QR code'),
        durationMs: 2600,
      });
      return;
    }
    controller.showNotification({
      title: tr('QR-код прочитан, в буфере', 'QR code read & copied'),
      subtitle: payload.text,
      actionLabel: payload.is_url ? tr('Открыть', 'Open') : undefined,
      onAction: payload.is_url
        ? () => {
            controller.suppressExpand(1200);
            void openExternalTarget(payload.text).catch((err) => {
              console.error('Failed to open QR url:', err);
            });
          }
        : undefined,
      durationMs: payload.is_url ? 5500 : 4200,
    });
  });

  await listenColorPicked((payload) => {
    controller.showNotification({
      title: `${tr('Цвет скопирован', 'Color copied')}: ${payload.hex}`,
      subtitle: payload.rgb,
      durationMs: 3200,
    });
  });

  await listenForceCollapse(() => {
    controller.forceIdle();
  });

  await listenSystemStats((stats) => {
    latestStats = stats;
    refreshIdlePill();
  });

  await listenVolume((volume) => {
    latestVolume = volume;
    if (controller.getState() === 'expanded' && isComposableTab(controller.getActiveTab())) {
      updateVolumeDom(volume, controlUi.draggingSlider);
      updateControlMasterVolumeDom(volume, controlUi.draggingSlider);
      const pct = volume.muted ? 0 : volume.level;
      tabContent.querySelectorAll<HTMLElement>('[data-wg-master-pct]').forEach((h) => {
        h.textContent = `${pct}%`;
      });
    } else if (controller.getState() === 'expanded' && controller.getActiveTab() === 'control') {
      updateControlMasterVolumeDom(volume, controlUi.draggingSlider);
    }
  });

  await listenShortcutsUpdated((shortcuts) => {
    latestShortcuts = shortcuts;
    if (controller.getState() === 'expanded' && isComposableTab(controller.getActiveTab())) {
      refreshHomeShortcutsSlot();
    }
  });

  await listenShortcutsAdded((names) => {
    if (names.length > 0) {
      controller.showNotification({
        title:
          names.length === 1
            ? tr('Ярлык добавлен', 'Shortcut added')
            : tr(`Добавлено ярлыков: ${names.length}`, `Shortcuts added: ${names.length}`),
        subtitle: names.join(', '),
        durationMs: 2600,
      });
    }
  });

  await listenFileDragHover(({ hovering, target }) => {
    if (hovering) {
      if (target === 'shelf') {
        shelfDragHover = true;
        fileDragHover = false;
        controller.setActiveTab('shelf');
      } else {
        fileDragHover = true;
        shelfDragHover = false;
        controller.setActiveTab('home');
      }
      controller.setPinnedOpen(true);
    } else {
      fileDragHover = false;
      shelfDragHover = false;
      controller.setPinnedOpen(false);
    }
    const dock = document.getElementById('shortcuts-dock');
    dock?.classList.toggle('is-drop-hover', fileDragHover);
    const shelfZone = document.getElementById('shelf-drop-zone');
    shelfZone?.classList.toggle('is-drop-hover', shelfDragHover);
  });

  agentsSnap = await getAgentsState().catch(() => EMPTY_AGENTS_SNAPSHOT);
  updateAgentsHeaderBtn();

  await listenAgentsUpdated((snap) => {
    agentsSnap = snap;
    updateAgentsHeaderBtn();
    refreshIdlePill();
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'agents') {
      refreshAgentsTabSlot();
    }
  });

  await listenAgentDecision((item) => {
    showAgentDecisionPrompt(item);
  });

  await listenAgentToast((ev) => {
    controller.showNotification({
      title: ev.state === 'error' ? `${ev.label}: ${tr('ошибка', 'error')}` : `${ev.label}: ${tr('готово', 'done')}`,
      subtitle: ev.detail,
      durationMs: 2800,
    });
  });

  await listenLayoutFixed((payload) => {
    const preview =
      payload.converted.length > 46
        ? `${payload.converted.slice(0, 45)}…`
        : payload.converted;
    controller.showNotification({
      title: tr('Раскладка исправлена', 'Layout fixed'),
      subtitle: preview,
      durationMs: 1100,
    });
  });

  // Плавное слежение глаз жильца за курсором по всему экрану (обновляем только CSS-переменные)
  await listenCursorGaze(({ x, y }) => {
    idleView.style.setProperty('--gaze-x', x.toFixed(3));
    idleView.style.setProperty('--gaze-y', y.toFixed(3));
  });

  // Автоматическая синхронизация hit-region и встроенных окон чата при смене разрешения/DPI/монитора
  await listenDisplayChanged(() => {
    controller.refreshHitRegion();
    if (
      controller.getState() === 'expanded' &&
      (controller.getActiveTab() === 'chat' || controller.getActiveTab() === 'calendar')
    ) {
      void hideChatWebviews();
    }
  });

  await listenPowerTimerUpdated((st) => {
    systemWidgets.powerStatus = st;
    syncSystemWidgetsTicker();
    if (controller.getState() === 'expanded' && activeTabHasKind(['power_timer'])) {
      patchWidgetsByKind('power_timer');
    }
  });

  await listenAudioLevel(({ level, beat }) => {
    if (!config.music_pulse || !latestMedia.active || !latestMedia.is_playing) {
      applyMusicPulseVisual(0, 0);
      return;
    }
    applyMusicPulseVisual(level, beat);
    if (beat > 0.28) {
      controller.pulseBeatEdge(beat);
    }
  });

  await listenMediaState(async (media) => {
    const prevKey = lastTrackKey;
    const isTrackChanged = media.active && media.track_key !== prevKey;

    latestMedia = media.active ? media : EMPTY_MEDIA;
    if (isTrackChanged || !media.active) {
      lastTrackKey = latestMedia.track_key;
    }

    if (isTrackChanged || (media.active && media.thumbnail && prevKey === media.track_key)) {
      currentPalette = await extractCoverPalette(latestMedia.track_key, latestMedia.thumbnail);
    } else if (!media.active) {
      latestLyrics = null;
      currentPalette = await extractCoverPalette('', null);
    }

    refreshIdlePill();

    if (latestMedia.active) {
      renderCompactPlayer(compactSlot, latestMedia, currentPalette);
    }

    if (isTrackChanged) {
      latestLyrics = null;
      if (latestMedia.is_playing) {
        controller.showCompactMedia(2600);
      }
      void loadLyricsForCurrentTrack(latestMedia);
    }

    if (controller.getState() === 'expanded' && isComposableTab(controller.getActiveTab())) {
      if (activeTabHasKind(['player_mini'])) {
        patchMiniPlayerWidgets(tabContent, latestMedia, latestVolume, currentPalette);
      }
      const nextCardSig = [
        latestMedia.active ? 1 : 0,
        latestMedia.track_key,
        latestMedia.is_playing ? 1 : 0,
        latestMedia.title,
        latestMedia.artist,
        latestMedia.thumbnail ? latestMedia.thumbnail.length : 0,
        latestMedia.can_prev ? 1 : 0,
        latestMedia.can_next ? 1 : 0,
        latestMedia.can_seek ? 1 : 0,
        latestMedia.duration_ms,
      ].join('|');
      if (nextCardSig !== lastMediaCardSig) {
        lastMediaCardSig = nextCardSig;
        refreshHomePlayerSlot();
      } else {
        updatePlayerTimelineDom(latestMedia, latestLyrics);
      }
    }
    if (!latestMedia.active || !latestMedia.is_playing) {
      applyMusicPulseVisual(0, 0);
    }
    syncProgressTicker();
    syncPillLyricsTicker();
  });

  await controller.init();
}

const urlParams = new URLSearchParams(window.location.search);
const windowMode = urlParams.get('mode');

if (windowMode === 'overlay') {
  void import('./modules/screenshot/overlay').then((m) =>
    m.bootstrapOverlay(urlParams.get('tool')),
  );
} else if (windowMode === 'pin') {
  void import('./modules/screenshot/pin').then((m) =>
    m.bootstrapPinWindow(urlParams.get('id')),
  );
} else if (windowMode === 'settings') {
  void import('./settings').then((m) => m.bootstrapSettingsWindow());
} else if (windowMode === 'command') {
  void import('./modules/command').then((m) => m.bootstrapCommandPalette());
} else {
  void bootstrap();
}
