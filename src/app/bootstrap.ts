import {
  setLang,
  tr,
} from '../core/i18n';
import {
  actionOpenTerminal,
  actionScreenshotFullscreen,
  cancelScreenRecording,
  EMPTY_AGENTS_SNAPSHOT,
  EMPTY_INDICATORS,
  EMPTY_PHONE_STATUS,
  EMPTY_RECORDING,
  fetchLyrics,
  getActiveTimers,
  getClipboardHistory,
  getConfig,
  getControlLiveMetrics,
  getControlSnapshot,
  getCurrencyRates,
  getDisksInfo,
  getMediaState,
  getNotesData,
  getPhoneStatus,
  getRecordingState,
  getShelfItems,
  getShortcuts,
  getSystemStats,
  getVolume,
  getWeather,
  hideChatWebviews,
  launchShortcut,
  openExternalTarget,
  openSettingsWindow,
  removeShortcut,
  reorderShortcuts,
  resolveAgentDecision,
  saveNotesData,
  setShelfTabActive,
  setWindowFocusable,
  showChatWebview,
  startIslandDrag,
  startScreenshotOverlay,
  startShelfDrag,
  startVoiceTyping,
  stopScreenRecording,
  translateText,
  updateTabsConfig,
  widgetsGetCleanupStats,
  widgetsGetGpuStatus,
  widgetsGetLocalPorts,
  widgetsGetPowerTimer,
  widgetsGetTopProcesses,
  widgetsListAudioOutputs,
  widgetsGetCryptoRates,
  widgetsGetSteamHub,
} from '../core/ipc';
import {
  buildSnowLayerMarkup,
  isWinterSeasonActive,
  updateGarlandSvgInPlace,
} from '../core/seasonal';
import {
  normalizePillSkin,
  updateSkinTopSvgInPlace,
} from '../core/skins';
import {
  IslandController,
} from '../core/state-machine';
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
} from '../core/types';
import {
  renderAgentsTab,
} from '../modules/agents';
import {
  DEFAULT_CALENDAR_URL,
  renderCalendarTab,
} from '../modules/calendar';
import {
  renderChatTab,
  type ChatUiState,
} from '../modules/chat';
import {
  renderClipboardTab,
  type ClipboardUiState,
} from '../modules/clipboard';
import {
  createInitialControlUiState,
  patchControlLiveDom,
  renderControlTab,
  updateControlMasterVolumeDom,
  type ControlUiState,
} from '../modules/control';
import {
  type ActionTileId,
  bindShortcutsDockInteractions,
  renderActionTiles,
  renderShortcutsDock,
} from '../modules/launcher';
import {
  canResizeWidgetInGrid,
} from '../modules/widgets/grid';
import {
  AmbientSoundEngine,
  createInitialExtraWidgetsRuntime,
  createInitialSystemWidgetsRuntime,
  formatPillCurrencyBadge,
  formatPowerCountdown,
  patchMiniPlayerWidgets,
  patchSingleWidgetCard,
  patchWidgetsLiveDom,
  widgetsContainKind,
  type ExtraWidgetsRuntime,
  type EyeBreakRuntimeState,
  type RandomPickerRuntimeState,
  type SystemWidgetsRuntime,
  type WidgetsRenderContext,
} from '../modules/widgets';
import {
  computeCurrentPositionMs,
  findActiveLyricIndex,
  renderCompactPlayer,
  renderHomePlayer,
  updatePlayerTimelineDom,
  updateVolumeDom,
} from '../modules/media';
import {
  extractCoverPalette,
  type CoverPalette,
} from '../modules/media/color';
import {
  getFilteredNotes,
  renderNotesTab,
  type NotesUiState,
} from '../modules/notes';
import {
  renderPhoneTab,
  type PhoneUiState,
} from '../modules/phone';
import {
  bindShelfDragOut,
  renderShelfTab,
} from '../modules/shelf';
import {
  formatRecDuration,
  measureIdleWidth,
  renderIdlePill,
} from '../modules/stats';
import {
  renderTextToolsTab,
  SOURCE_LANGS,
  TARGET_LANGS,
  getLangShortLabel,
  type TextToolsStatus,
  type TextToolsUiState,
} from '../modules/text-tools';
import {
  renderWeatherTab,
  type WeatherUiState,
} from '../modules/weather';
import {
  renderNotificationContent,
} from '../ui/notification';
import {
  getVisibleTabs,
  getWidgetsForTab,
  renderTabBody,
} from '../ui/tabs';
import { mountIslandShell } from './shell';
import { handleCoreTabClick } from './clicks-core';
import { handleWidgetTabClick } from './clicks-widgets';
import { handleMediaTabClick } from './clicks-media';
import { bindTabInputHandlers } from './input-handlers';
import { bindTauriEventListeners } from './event-listeners';
import { bindUpdateNotifications } from './updater-notify';

export async function bootstrapIsland(): Promise<void> {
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
  const {
    bgPath,
    clipPath,
    pulsePath,
    skinTopGroup,
    garlandGroup,
    snowLayer,
    surfaceEl,
    idleView,
    compactSlot,
    notifSlot,
    tabsList,
    tabContent,
    tabsClock,
    tabsRecGroup,
    tabsRecTimer,
    recStopHeaderBtn,
    recCancelHeaderBtn,
    openAgentsBtn,
    agentsHdrBadge,
    openSettingsBtn,
    collapseIslandBtn,
  } = mountIslandShell(app, config);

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
  const ctx: any = {
    get config() { return config; },
    set config(v: any) { config = v; },
    get latestStats() { return latestStats; },
    set latestStats(v: any) { latestStats = v; },
    get latestMedia() { return latestMedia; },
    set latestMedia(v: any) { latestMedia = v; },
    get latestVolume() { return latestVolume; },
    set latestVolume(v: any) { latestVolume = v; },
    get latestWeather() { return latestWeather; },
    set latestWeather(v: any) { latestWeather = v; },
    get latestClipboard() { return latestClipboard; },
    set latestClipboard(v: any) { latestClipboard = v; },
    get latestRecording() { return latestRecording; },
    set latestRecording(v: any) { latestRecording = v; },
    get latestTimers() { return latestTimers; },
    set latestTimers(v: any) { latestTimers = v; },
    get latestShelf() { return latestShelf; },
    set latestShelf(v: any) { latestShelf = v; },
    get latestNotes() { return latestNotes; },
    set latestNotes(v: any) { latestNotes = v; },
    get latestShortcuts() { return latestShortcuts; },
    set latestShortcuts(v: any) { latestShortcuts = v; },
    get latestLyrics() { return latestLyrics; },
    set latestLyrics(v: any) { latestLyrics = v; },
    get currentPalette() { return currentPalette; },
    set currentPalette(v: any) { currentPalette = v; },
    get lastTrackKey() { return lastTrackKey; },
    set lastTrackKey(v: any) { lastTrackKey = v; },
    get fileDragHover() { return fileDragHover; },
    set fileDragHover(v: any) { fileDragHover = v; },
    get shelfDragHover() { return shelfDragHover; },
    set shelfDragHover(v: any) { shelfDragHover = v; },
    get progressTickerId() { return progressTickerId; },
    set progressTickerId(v: any) { progressTickerId = v; },
    get citySearchTimer() { return citySearchTimer; },
    set citySearchTimer(v: any) { citySearchTimer = v; },
    get translateReqSeq() { return translateReqSeq; },
    set translateReqSeq(v: any) { translateReqSeq = v; },
    get textStatusTimer() { return textStatusTimer; },
    set textStatusTimer(v: any) { textStatusTimer = v; },
    get chatFeedbackTimer() { return chatFeedbackTimer; },
    set chatFeedbackTimer(v: any) { chatFeedbackTimer = v; },
    get latestIndicators() { return latestIndicators; },
    set latestIndicators(v: any) { latestIndicators = v; },
    get copiedBadgeActive() { return copiedBadgeActive; },
    set copiedBadgeActive(v: any) { copiedBadgeActive = v; },
    get copiedBadgeTimer() { return copiedBadgeTimer; },
    set copiedBadgeTimer(v: any) { copiedBadgeTimer = v; },
    get prevMicAppsKey() { return prevMicAppsKey; },
    set prevMicAppsKey(v: any) { prevMicAppsKey = v; },
    get micAppLabel() { return micAppLabel; },
    set micAppLabel(v: any) { micAppLabel = v; },
    get micAppTimer() { return micAppTimer; },
    set micAppTimer(v: any) { micAppTimer = v; },
    get unreadWinNotifs() { return unreadWinNotifs; },
    set unreadWinNotifs(v: any) { unreadWinNotifs = v; },
    get pillLyricLine() { return pillLyricLine; },
    set pillLyricLine(v: any) { pillLyricLine = v; },
    get pillLyricsTickerId() { return pillLyricsTickerId; },
    set pillLyricsTickerId(v: any) { pillLyricsTickerId = v; },
    get winterActive() { return winterActive; },
    set winterActive(v: any) { winterActive = v; },
    get lastWinterActive() { return lastWinterActive; },
    set lastWinterActive(v: any) { lastWinterActive = v; },
    get notesSaveTimer() { return notesSaveTimer; },
    set notesSaveTimer(v: any) { notesSaveTimer = v; },
    get latestDisks() { return latestDisks; },
    set latestDisks(v: any) { latestDisks = v; },
    get lastDisksFetchedAt() { return lastDisksFetchedAt; },
    set lastDisksFetchedAt(v: any) { lastDisksFetchedAt = v; },
    get lastTabsLayoutSig() { return lastTabsLayoutSig; },
    set lastTabsLayoutSig(v: any) { lastTabsLayoutSig = v; },
    get lastRenderedPlayerSig() { return lastRenderedPlayerSig; },
    set lastRenderedPlayerSig(v: any) { lastRenderedPlayerSig = v; },
    get lastMediaCardSig() { return lastMediaCardSig; },
    set lastMediaCardSig(v: any) { lastMediaCardSig = v; },
    get controlTickerId() { return controlTickerId; },
    set controlTickerId(v: any) { controlTickerId = v; },
    get controlLiveInFlight() { return controlLiveInFlight; },
    set controlLiveInFlight(v: any) { controlLiveInFlight = v; },
    get eyeBreakIntervalId() { return eyeBreakIntervalId; },
    set eyeBreakIntervalId(v: any) { eyeBreakIntervalId = v; },
    get systemWidgetsTickerId() { return systemWidgetsTickerId; },
    set systemWidgetsTickerId(v: any) { systemWidgetsTickerId = v; },
    get systemWidgetsLiveInFlight() { return systemWidgetsLiveInFlight; },
    set systemWidgetsLiveInFlight(v: any) { systemWidgetsLiveInFlight = v; },
    get systemWidgetsTickCounter() { return systemWidgetsTickCounter; },
    set systemWidgetsTickCounter(v: any) { systemWidgetsTickCounter = v; },
    get confirmKillTimer() { return confirmKillTimer; },
    set confirmKillTimer(v: any) { confirmKillTimer = v; },
    get lastCurrencyFetchedAt() { return lastCurrencyFetchedAt; },
    set lastCurrencyFetchedAt(v: any) { lastCurrencyFetchedAt = v; },
    get pillCurrencyTimerId() { return pillCurrencyTimerId; },
    set pillCurrencyTimerId(v: any) { pillCurrencyTimerId = v; },
    get agentsSnap() { return agentsSnap; },
    set agentsSnap(v: any) { agentsSnap = v; },
    get currentTimeStr() { return currentTimeStr; },
    set currentTimeStr(v: any) { currentTimeStr = v; },
    get controller() { return controller; },
    set controller(v: any) { controller = v; },
    get islandDragCand() { return islandDragCand; },
    set islandDragCand(v: any) { islandDragCand = v; },
    get islandDragActive() { return islandDragActive; },
    set islandDragActive(v: any) { islandDragActive = v; },
    controlBrightnessTimers,
    controlAppVolTimers,
    controlUi,
    countdownEditingIds,
    eyeBreakStates,
    randomResults,
    systemWidgets,
    extraWidgets,
    ambientEngine,
    phoneUi,
    notesUi,
    weatherUi,
    clipboardUi,
    chatUi,
    textToolsUi,
    bgPath,
    clipPath,
    pulsePath,
    skinTopGroup,
    garlandGroup,
    snowLayer,
    surfaceEl,
    idleView,
    compactSlot,
    notifSlot,
    tabsList,
    tabContent,
    tabsClock,
    tabsRecGroup,
    tabsRecTimer,
    recStopHeaderBtn,
    recCancelHeaderBtn,
    openAgentsBtn,
    agentsHdrBadge,
    openSettingsBtn,
    collapseIslandBtn,
    syncInteractionDataset,
    formatTime,
    renderTabsHeader,
    refreshIdlePill,
    updateSkinTopForFrame,
    updateGarlandForFrame,
    applySeasonalMode,
    applyMusicPulseVisual,
    refreshRecordingUi,
    refreshHomePlayerSlot,
    refreshHomeShortcutsSlot,
    refreshShelfTabSlot,
    refreshNotesTabSlot,
    refreshControlTabSlot,
    refreshPhoneTabSlot,
    updateAgentsHeaderBtn,
    refreshAgentsTabSlot,
    showAgentDecisionPrompt,
    loadPhoneStatus,
    isComposableTab,
    activeTabHasKind,
    canSafelyRefreshActiveWidgets,
    loadControlSnapshot,
    pollControlLive,
    syncControlTicker,
    scheduleNotesSave,
    saveNotesImmediately,
    getActiveNote,
    createNewNote,
    refreshChatTabSlot,
    refreshCalendarTabSlot,
    measureCalendarHostRect,
    syncActiveCalendarWebview,
    setChatFeedback,
    measureChatHostRect,
    syncActiveChatWebview,
    refreshTextToolsTabSlot,
    pushTextUndoSnapshot,
    setTextToolsStatus,
    applyEditorTextChange,
    undoLastTextAction,
    runTextTranslation,
    refreshClipboardTabSlot,
    refreshWeatherTabSlot,
    closeCityPicker,
    openCityPicker,
    syncPillLyricsTicker,
    syncProgressTicker,
    buildWidgetsContext,
    patchWidgetsByKind,
    loadActiveSystemWidgets,
    refreshCurrencyData,
    syncPillCurrencyScheduler,
    pollSystemWidgetsLive,
    syncSystemWidgetsTicker,
    findWidgetInTabs,
    mutateWidgetData,
    getOrInitEyeBreak,
    playGentleChime,
    syncEyeBreakTicker,
    renderTabContent,
    showNotificationInSlot,
    loadLyricsForCurrentTrack,
    handleActionTileClick,
    updateCustomDockItems,
    applyVisualConfig,
  };

  tabContent.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (handleCoreTabClick(ctx, target, event)) return;
    if (handleWidgetTabClick(ctx, target)) return;
    handleMediaTabClick(target, event);
  });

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

  bindTabInputHandlers(ctx);
  await bindTauriEventListeners(ctx);
  await bindUpdateNotifications(controller);
  await controller.init();
}
