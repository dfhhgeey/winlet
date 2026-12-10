import './styles/main.css';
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
  getActiveTimers,
  getAgentsState,
  getClipboardHistory,
  getConfig,
  getControlLiveMetrics,
  getControlSnapshot,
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
  updateWeatherConfig,
} from './core/ipc';
import {
  buildGarlandSvgMarkup,
  buildSnowLayerMarkup,
  isWinterSeasonActive,
} from './core/seasonal';
import { buildSkinTopSvgMarkup, normalizePillSkin } from './core/skins';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  IslandController,
} from './core/state-machine';
import type {
  AgentDecisionItem,
  AgentsSnapshotPayload,
  AppConfig,
  AppShortcut,
  ChatRect,
  ClipboardEntry,
  LyricsPayload,
  MediaStatePayload,
  NotesData,
  NotificationPayload,
  PillIndicatorsPayload,
  RecordingStatePayload,
  ShelfItem,
  SystemStatsPayload,
  TabId,
  TimerEntry,
  VolumePayload,
  WeatherPayload,
} from './core/types';
import { renderAgentsTab } from './modules/agents';
import { renderChatTab, type ChatUiState } from './modules/chat';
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
import { renderTabBody, TABS } from './ui/tabs';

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
    folders: [{ id: 'general', name: 'Общее' }],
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
  let unreadWinNotifs = 0;
  let pillLyricLine: string | null = null;
  let pillLyricsTickerId: number | null = null;
  let winterActive = isWinterSeasonActive(config.seasonal_mode);
  let lastGarlandKey = '';
  let lastSkinTopKey = '';

  let notesSaveTimer: number | null = null;
  let controlTickerId: number | null = null;
  let controlLiveInFlight = false;
  const controlBrightnessTimers = new Map<string, number>();
  const controlAppVolTimers = new Map<string, number>();
  const controlUi: ControlUiState = createInitialControlUiState();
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
                <button type="button" class="tabs-rec-stop-btn" id="btn-rec-stop-header" title="Остановить запись экрана и сохранить MP4">
                  <span class="rec-live-dot"></span>
                  <span id="tabs-rec-timer">00:00</span>
                  <span class="tabs-rec-stop-sq"></span>
                </button>
                <button type="button" class="tabs-rec-cancel-btn" id="btn-rec-cancel-header" title="Отменить запись без сохранения">
                  ${icons.close(11)}
                </button>
              </div>
              <button type="button" class="tabs-bell-btn" id="btn-open-agents" title="ИИ-агенты (Antigravity и OpenCode)">
                ${icons.bot(13)}
                <span class="agents-hdr-badge" id="agents-hdr-badge" hidden></span>
              </button>
              <button type="button" class="tabs-bell-btn" id="btn-open-settings" title="Настройки Win Island">
                ${icons.settings(13)}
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

  const formatTime = (): string => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  let currentTimeStr = formatTime();

  const renderTabsHeader = (activeTab: TabId): void => {
    tabsList.innerHTML = TABS.map(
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
    ).join('');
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
    );
    controller.setIdleWidth(measureIdleWidth(idleView));
  };

  const updateSkinTopForFrame = (x: number, y: number, width: number, radius: number): void => {
    const skin = normalizePillSkin(config.pill_skin);
    const skinColor = config.pill_skin_color || '';
    const showTop = skin !== 'none' && (!controller || controller.getState() === 'idle');
    if (!showTop) {
      if (lastSkinTopKey !== 'off') {
        lastSkinTopKey = 'off';
        skinTopGroup.innerHTML = '';
      }
      return;
    }
    const qx = Math.round(x / 2) * 2;
    const qw = Math.round(width / 2) * 2;
    const qr = Math.round(radius / 2) * 2;
    const key = `${skin}:${skinColor}:${qx}:${qw}:${qr}`;
    if (key === lastSkinTopKey) return;
    lastSkinTopKey = key;
    skinTopGroup.innerHTML = buildSkinTopSvgMarkup(skin, x, y, width, radius, true, skinColor);
  };

  const updateGarlandForFrame = (x: number, y: number, width: number, radius: number): void => {
    if (!winterActive) {
      if (lastGarlandKey !== 'off') {
        lastGarlandKey = 'off';
        garlandGroup.innerHTML = '';
      }
      return;
    }
    // Квантуем координаты до 2 px, чтобы не пересобирать SVG-узлы гирлянды лишний раз
    const qx = Math.round(x / 2) * 2;
    const qw = Math.round(width / 2) * 2;
    const qr = Math.round(radius / 2) * 2;
    const key = `${qx}:${qw}:${qr}`;
    if (key === lastGarlandKey) return;
    lastGarlandKey = key;
    garlandGroup.innerHTML = buildGarlandSvgMarkup(x, y, width, radius);
  };

  const applySeasonalMode = (mode: string | undefined): void => {
    winterActive = isWinterSeasonActive(mode);
    surfaceEl.classList.toggle('is-seasonal-winter', winterActive);
    if (winterActive) {
      if (!snowLayer.hasChildNodes()) {
        snowLayer.innerHTML = buildSnowLayerMarkup();
      }
      if (controller) {
        const g = controller.getCurrentGeometry();
        lastGarlandKey = '';
        updateGarlandForFrame(g.x, g.y, g.width, g.radius);
      }
    } else {
      snowLayer.innerHTML = '';
      lastGarlandKey = 'off';
      garlandGroup.innerHTML = '';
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
      tilesSlot.innerHTML = renderActionTiles(latestRecording);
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
              label: 'Отмена',
              variant: 'deny' as const,
              onClick: () => {
                void resolveAgentDecision(item.id, 'cancel');
              },
            },
          ]
        : [
            {
              label: 'Разрешить',
              variant: 'allow' as const,
              onClick: () => {
                void resolveAgentDecision(item.id, 'allow');
              },
            },
            {
              label: 'Запретить',
              variant: 'deny' as const,
              onClick: () => {
                void resolveAgentDecision(item.id, 'deny');
              },
            },
          ];

    controller.showNotification({
      id: item.id,
      title: item.title,
      subtitle: item.detail || `${item.label} ждёт вашего решения`,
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

  const loadControlSnapshot = async (showSpinner: boolean): Promise<void> => {
    if (showSpinner && !controlUi.snapshot) {
      controlUi.loading = true;
      controlUi.error = null;
      refreshControlTabSlot();
    }
    try {
      const snap = await getControlSnapshot();
      controlUi.loading = false;
      controlUi.error = null;
      if (snap) {
        controlUi.snapshot = snap;
      }
    } catch (err) {
      controlUi.loading = false;
      controlUi.error = String(err);
    }
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'control') {
      refreshControlTabSlot();
    }
  };

  const pollControlLive = async (): Promise<void> => {
    if (controlLiveInFlight) return;
    if (controller.getState() !== 'expanded' || controller.getActiveTab() !== 'control') return;
    controlLiveInFlight = true;
    try {
      const live = await getControlLiveMetrics();
      if (!live) return;
      if (controlUi.snapshot) {
        controlUi.snapshot.load = live.load;
        controlUi.snapshot.sessions = live.sessions;
        controlUi.snapshot.master_volume = live.master_volume;
      }
      if (controller.getState() === 'expanded' && controller.getActiveTab() === 'control') {
        patchControlLiveDom(live.load, live.sessions, controlUi.draggingSlider);
      }
    } catch (err) {
      console.error('Control live metrics error:', err);
    } finally {
      controlLiveInFlight = false;
    }
  };

  const syncControlTicker = (): void => {
    const shouldRun =
      controller.getState() === 'expanded' && controller.getActiveTab() === 'control';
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
    const rect = measureChatHostRect();
    if (!rect) return;

    const providerId = chatUi.activeProviderId;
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
    setTextToolsStatus({ kind: 'info', message: 'Последнее действие отменено' }, 2600);
  };

  const runTextTranslation = async (): Promise<void> => {
    const sourceText = textToolsUi.text;
    if (!sourceText.trim()) {
      setTextToolsStatus({ kind: 'error', message: 'Введите или вставьте текст для перевода' }, 3000);
      return;
    }

    const reqId = ++translateReqSeq;
    textToolsUi.openLangMenu = null;
    textToolsUi.translating = true;
    textToolsUi.status = { kind: 'info', message: 'Выполняю перевод…' };
    if (controller.getActiveTab() === 'text') {
      refreshTextToolsTabSlot(false);
    }

    try {
      const res = await translateText(sourceText, textToolsUi.sourceLang, textToolsUi.targetLang);
      if (reqId !== translateReqSeq) return;

      textToolsUi.translating = false;
      const srcCode = getLangShortLabel(res.detected_source, SOURCE_LANGS);
      const tgtCode = getLangShortLabel(res.target_lang, TARGET_LANGS);
      const cacheTag = res.from_cache ? ' · кэш' : '';
      applyEditorTextChange(
        res.translated_text,
        {
          kind: 'success',
          message: `Переведено: ${srcCode} → ${tgtCode} (${res.provider}${cacheTag})`,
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
    const shouldRun =
      controller.getState() === 'expanded' &&
      controller.getActiveTab() === 'home' &&
      latestMedia.active &&
      latestMedia.is_playing;

    if (shouldRun && progressTickerId === null) {
      updatePlayerTimelineDom(latestMedia, latestLyrics);
      progressTickerId = window.setInterval(() => {
        updatePlayerTimelineDom(latestMedia, latestLyrics);
      }, 250);
    } else if (!shouldRun && progressTickerId !== null) {
      window.clearInterval(progressTickerId);
      progressTickerId = null;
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
      recording: latestRecording,
      shelfItems: latestShelf,
      shelfDragHover,
      notesData: latestNotes,
      notesUi,
      timers: latestTimers,
      controlUi,
      phoneUi,
      agentsSnap,
    });
    syncProgressTicker();
    syncControlTicker();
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
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'home') {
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
            title: 'Не удалось открыть терминал',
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
            title: 'Скриншот экрана в буфере',
            subtitle: `${w} × ${h} px`,
            durationMs: 2800,
          });
        } catch (err) {
          controller.showNotification({
            title: 'Ошибка скриншота',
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
            title: 'Не удалось открыть захват',
            subtitle: String(err),
            durationMs: 3000,
          });
        }
        return;

      case 'voice':
        controller.forceIdle();
        void startVoiceTyping(true).catch((err) => {
          controller.showNotification({
            title: 'Ошибка голосового ввода',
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
            title: 'Не удалось открыть запись экрана',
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
          if (controller.getActiveTab() === 'home') {
            refreshHomePlayerSlot();
            refreshHomeShortcutsSlot();
          } else if (controller.getActiveTab() === 'weather') {
            refreshWeatherTabSlot();
          } else if (controller.getActiveTab() === 'clipboard') {
            refreshClipboardTabSlot();
          } else if (controller.getActiveTab() === 'text') {
            refreshTextToolsTabSlot();
          } else if (controller.getActiveTab() === 'chat') {
            refreshChatTabSlot();
          } else if (controller.getActiveTab() === 'shelf') {
            refreshShelfTabSlot();
          } else if (controller.getActiveTab() === 'notes') {
            refreshNotesTabSlot();
          } else if (controller.getActiveTab() === 'control') {
            refreshControlTabSlot();
            void loadControlSnapshot(controlUi.snapshot === null);
          } else if (controller.getActiveTab() === 'phone') {
            refreshPhoneTabSlot();
            void loadPhoneStatus();
          } else if (controller.getActiveTab() === 'agents') {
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
        syncPillLyricsTicker();
        const g = controller.getCurrentGeometry();
        lastSkinTopKey = '';
        updateSkinTopForFrame(g.x, g.y, g.width, g.radius);
      },
      onExpandedSettled: () => {
        if (controller.getActiveTab() === 'chat') {
          void syncActiveChatWebview();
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
        if (tab !== 'chat') {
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
        }
        if (tab === 'control' && controller.getState() === 'expanded') {
          void loadControlSnapshot(controlUi.snapshot === null);
        }
        if (tab === 'phone' && controller.getState() === 'expanded') {
          void loadPhoneStatus();
        }
        syncControlTicker();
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

  // Привязываем перетаскивание порядка, запуск по клику и удаление по ПКМ в доке ярлыков
  bindShortcutsDockInteractions(tabContent, {
    onLaunch: (path) => {
      void launchShortcut(path).catch((err) => {
        controller.showNotification({
          title: 'Не удалось запустить',
          subtitle: String(err),
          durationMs: 3000,
        });
      });
    },
    onRemove: (id) => {
      void removeShortcut(id).then((updated) => {
        latestShortcuts = updated;
        refreshHomeShortcutsSlot();
      });
    },
    onReorder: (orderedIds) => {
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
            title: 'Не удалось перетащить файл',
            subtitle: String(err),
            durationMs: 2600,
          });
        });
      },
      onOpenFile: (path) => {
        void openExternalTarget(path).catch((err) => {
          controller.showNotification({
            title: 'Не удалось открыть файл',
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
    if (target.closest('.ctrl-range')) {
      controlUi.draggingSlider = true;
    }
  });

  window.addEventListener('mouseup', () => {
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
          title: 'Команда хука скопирована',
          subtitle: 'Готово для вставки в Antigravity / PowerShell',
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
            title: 'Плагин OpenCode установлен',
            subtitle: 'Перезапустите OpenCode для активации',
            durationMs: 2400,
          });
        })
        .catch((err) => {
          controller.showNotification({
            title: 'Ошибка установки плагина',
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
          title: 'Плагин OpenCode удалён',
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
            title: 'Ошибка сервера телефона',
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
          title: 'Ссылка скопирована',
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
            title: 'Буфер пуст',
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
            title: 'Полка пуста',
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
          title: 'Скопировано в буфер',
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

    // -5. Вкладка «Управление»: Wi-Fi, Bluetooth, микшер громкости, системные ссылки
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
          title: 'Не удалось открыть параметры',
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
              title: 'Ошибка Wi-Fi',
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
              title: 'Ошибка Bluetooth',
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
            if (controlUi.snapshot) {
              patchControlLiveDom(controlUi.snapshot.load, controlUi.snapshot.sessions, false);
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
              title: added.length === 1 ? 'Файл на Полке' : `На Полку добавлено: ${added.length}`,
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
            title: 'Файл скопирован в буфер',
            subtitle: 'Можно вставить по Ctrl+V',
            durationMs: 2200,
          });
        })
        .catch((err) => {
          controller.showNotification({
            title: 'Не удалось скопировать файл',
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
          const sel = window.getSelection()?.toString() || 'код';
          document.execCommand('insertHTML', false, `<code>${sel.replace(/</g, '&lt;')}</code>&nbsp;`);
        } else if (fmt === 'checklist') {
          document.execCommand(
            'insertHTML',
            false,
            `<div class="note-check-row"><input type="checkbox" class="note-check-box" /> <span>Задача</span></div>`,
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
      const label = cur?.title?.trim() || `Таймер ${mins} мин`;
      void addTimer(label, mins * 60, false);
      return;
    }

    if (target.closest('#btn-note-timer-custom')) {
      const inp = document.getElementById('note-timer-mins') as HTMLInputElement | null;
      const mins = Math.max(1, Math.min(360, Number(inp?.value || notesUi.customMinutes || '10')));
      const cur = getActiveNote();
      const label = cur?.title?.trim() || `Таймер ${mins} мин`;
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
      const label = cur?.title?.trim() || cur?.plain_preview || 'Напоминание';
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
        const label = cur?.title?.trim() || cur?.plain_preview || `Напоминание на ${val}`;
        notesUi.reminderMenuOpen = false;
        void addTimer(label, diffSec, true);
        refreshNotesTabSlot();
      }
      return;
    }

    // -2. Вкладка «Чат»: переключение провайдеров, обновление, новый чат, вставка из буфера, браузер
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
      const rect = measureChatHostRect();
      if (rect) {
        void newChatWebview(chatUi.activeProviderId, rect)
          .then(() => setChatFeedback('info', 'Новый чат'))
          .catch((err) => setChatFeedback('error', String(err)));
      }
      return;
    }

    if (target.closest('#btn-chat-paste')) {
      void pasteClipboardIntoChat(chatUi.activeProviderId)
        .then(() => setChatFeedback('success', 'Вставлено'))
        .catch((err) => setChatFeedback('error', String(err)));
      return;
    }

    if (target.closest('#btn-chat-browser') || target.closest('#btn-chat-error-browser')) {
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
      setTextToolsStatus({ kind: 'info', message: 'Голосовой ввод Windows (Win+H) запущен — диктуйте' }, 3600);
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
          setTextToolsStatus({ kind: 'success', message: 'Результат скопирован в буфер' }, 2600);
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
            setTextToolsStatus({ kind: 'info', message: 'В буфере обмена нет текста' }, 2600);
            return;
          }
          applyEditorTextChange(
            clipText,
            { kind: 'info', message: 'Вставлено из буфера обмена' },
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
      applyEditorTextChange('', { kind: 'info', message: 'Поле очищено' }, true, 2400);
      return;
    }

    if (target.closest('#btn-text-paste-window')) {
      if (!textToolsUi.text) return;
      const area = document.getElementById('text-tools-editor') as HTMLTextAreaElement | null;
      area?.blur();
      void setWindowFocusable(false);
      void pasteTextToPreviousWindow(textToolsUi.text)
        .then(() => {
          setTextToolsStatus({ kind: 'success', message: 'Вставлено в предыдущее окно' }, 2600);
        })
        .catch((err) => {
          setTextToolsStatus({ kind: 'error', message: `Не удалось вставить: ${err}` }, 3600);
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
            title: 'Не удалось открыть запись',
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
            title: 'Не удалось вставить',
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

    // 2. Кнопка «+» добавления ярлыка
    if (target.closest('#btn-add-shortcut')) {
      controller.setPinnedOpen(true);
      void pickAndAddShortcut()
        .then((added) => {
          if (added) {
            controller.showNotification({
              title: 'Ярлык добавлен',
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

  // Ввод текста в поиске города, поиске по буферу, редакторе текста, заметках и ползунке громкости
  const isFocusableTabField = (el: HTMLElement): boolean =>
    el.id === 'clipboard-search' ||
    el.id === 'text-tools-editor' ||
    el.id === 'note-title-input' ||
    el.id === 'note-body-editor' ||
    el.id === 'note-folder-input' ||
    el.id === 'note-timer-mins' ||
    el.id === 'note-remind-time-input' ||
    el.id === 'phone-text-input';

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

    if (el.id === 'phone-text-input' && event.key === 'Enter') {
      event.preventDefault();
      document.getElementById('btn-phone-send-text')?.click();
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

  tabContent.addEventListener('input', (event) => {
    const el = event.target as HTMLElement;

    if (el.id === 'phone-text-input') {
      phoneUi.draftText = (el as HTMLInputElement).value;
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
        if (listTitle) listTitle.textContent = cur.title || 'Без названия';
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
        if (listPrev) listPrev.textContent = cur.plain_preview || 'Пустая заметка';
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
          title: 'Не удалось изменить яркость',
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
  refreshIdlePill();
  renderTabsHeader(controller.getActiveTab());
  renderTabContent(controller.getActiveTab());

  if (latestMedia.active) {
    renderCompactPlayer(compactSlot, latestMedia, currentPalette);
    void loadLyricsForCurrentTrack(latestMedia);
  }

  await listenConfigUpdated(async (updatedCfg) => {
    config = updatedCfg;
    applyVisualConfig(updatedCfg);
    applySeasonalMode(updatedCfg.seasonal_mode);
    {
      const g = controller.getCurrentGeometry();
      lastSkinTopKey = '';
      updateSkinTopForFrame(g.x, g.y, g.width, g.radius);
    }
    if (!updatedCfg.music_pulse) {
      applyMusicPulseVisual(0, 0);
    }
    controller.updateConfig(updatedCfg);

    if (
      !updatedCfg.chat.providers.some((p) => p.id === chatUi.activeProviderId) &&
      updatedCfg.chat.providers.length > 0
    ) {
      chatUi.activeProviderId = updatedCfg.chat.providers[0].id;
    }

    latestStats = await getSystemStats();
    syncPillLyricsTicker();
    refreshIdlePill();
    if (controller.getState() === 'expanded') {
      const active = controller.getActiveTab();
      if (active === 'clipboard') refreshClipboardTabSlot();
      else if (active === 'weather') refreshWeatherTabSlot();
      else if (active === 'chat') refreshChatTabSlot();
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
        title: names.length === 1 ? 'Файл на Полке' : `На Полке: +${names.length} файлов`,
        subtitle: names.join(', '),
        durationMs: 2600,
      });
    }
  });

  await listenTimerFired((payload) => {
    controller.showNotification({
      title: payload.is_reminder ? 'Напоминание' : 'Таймер завершён',
      subtitle: payload.label,
      actionLabel: 'Ок',
      onAction: () => {},
      durationMs: 7000,
    });
  });

  await listenChatStatus((payload) => {
    chatUi.statuses[payload.provider_id] = payload;
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'chat') {
      refreshChatTabSlot();
    }
  });

  await listenWeatherUpdate((weather) => {
    latestWeather = weather;
    refreshIdlePill();
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'weather') {
      refreshWeatherTabSlot(true);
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
        title: `Скопировано: ${payload.preview}`,
        subtitle:
          payload.kind === 'link'
            ? 'Ссылка сохранена в историю'
            : payload.kind === 'image'
              ? 'Изображение сохранено в буфер'
              : undefined,
        durationMs: 1000,
      });
    }
  });

  latestIndicators = await getPillIndicators().catch(() => EMPTY_INDICATORS);
  refreshIdlePill();

  await listenIndicatorsUpdate((payload) => {
    latestIndicators = payload;
    refreshIdlePill();
  });

  await listenWinNotification((payload) => {
    if (!config.pill.show_win_notifications) return;
    if (controller.getState() !== 'expanded') {
      unreadWinNotifs = Math.min(99, unreadWinNotifs + 1);
      refreshIdlePill();
    }
    controller.showNotification({
      title: payload.title || 'Уведомление Windows',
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
        title: payload.kind === 'photo' ? 'Фото с телефона' : 'Файл с телефона',
        subtitle: payload.name,
        actionLabel: fpath ? 'Открыть' : undefined,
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
        title: isLink ? 'Ссылка с телефона' : 'Текст с телефона',
        subtitle: textVal.length > 54 ? `${textVal.slice(0, 53)}…` : textVal,
        actionLabel: isLink ? 'Открыть' : 'Копировать',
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
      actionLabel: openPath ? 'Открыть' : undefined,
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
        title: 'Текст не распознан',
        subtitle: 'Попробуйте выделить более чёткую область',
        durationMs: 2600,
      });
      return;
    }
    const recognized = payload.text;
    const oneLine = recognized.replace(/\s+/g, ' ').trim();
    const preview = oneLine.length > 52 ? `${oneLine.slice(0, 51)}…` : oneLine;

    controller.showNotification({
      title: 'Текст распознан, в буфере',
      subtitle: preview,
      actionLabel: 'Перевести',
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
        title: 'QR-код не найден',
        subtitle: 'Выделите область вокруг кода плотнее',
        durationMs: 2600,
      });
      return;
    }
    controller.showNotification({
      title: 'QR-код прочитан, в буфере',
      subtitle: payload.text,
      actionLabel: payload.is_url ? 'Открыть' : undefined,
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
      title: `Цвет скопирован: ${payload.hex}`,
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
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'home') {
      updateVolumeDom(volume);
    } else if (controller.getState() === 'expanded' && controller.getActiveTab() === 'control') {
      updateControlMasterVolumeDom(volume);
    }
  });

  await listenShortcutsUpdated((shortcuts) => {
    latestShortcuts = shortcuts;
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'home') {
      refreshHomeShortcutsSlot();
    }
  });

  await listenShortcutsAdded((names) => {
    if (names.length > 0) {
      controller.showNotification({
        title: names.length === 1 ? 'Ярлык добавлен' : `Добавлено ярлыков: ${names.length}`,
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
      title: ev.state === 'error' ? `${ev.label}: ошибка` : `${ev.label}: готово`,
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
      title: 'Раскладка исправлена',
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
    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'chat') {
      void hideChatWebviews();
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

    if (controller.getState() === 'expanded' && controller.getActiveTab() === 'home') {
      refreshHomePlayerSlot();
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
