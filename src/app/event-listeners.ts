import {
  setLang,
  tr,
} from '../core/i18n';
import {
  EMPTY_AGENTS_SNAPSHOT,
  EMPTY_INDICATORS,
  EMPTY_MEDIA,
  getAgentsState,
  getPillIndicators,
  getSystemStats,
  hideChatWebviews,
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
  openExternalTarget,
  phoneCopyText,
  listenPowerTimerUpdated,
} from '../core/ipc';
import {
  CALENDAR_PROVIDER_ID,
  GEMINI_API_PROVIDER_ID,
  PillIndicatorsPayload,
} from '../core/types';
import {
  renderGeminiMessagesHtml,
} from '../modules/chat';
import {
  updateControlMasterVolumeDom,
} from '../modules/control';
import {
  patchMiniPlayerWidgets,
  patchQuickTimersWidgets,
  patchWeatherMiniWidgets,
} from '../modules/widgets';
import {
  renderCompactPlayer,
  updatePlayerTimelineDom,
  updateVolumeDom,
} from '../modules/media';
import {
  extractCoverPalette,
} from '../modules/media/color';
import {
  getVisibleTabs,
} from '../ui/tabs';

export async function bindTauriEventListeners(ctx: any): Promise<void> {
  const controlUi = ctx.controlUi;
  const systemWidgets = ctx.systemWidgets;
  const phoneUi = ctx.phoneUi;
  const chatUi = ctx.chatUi;
  const textToolsUi = ctx.textToolsUi;
  const idleView = ctx.idleView as HTMLElement;
  const compactSlot = ctx.compactSlot as HTMLElement;
  const tabContent = ctx.tabContent as HTMLElement;
  const recStopHeaderBtn = ctx.recStopHeaderBtn;
  const recCancelHeaderBtn = ctx.recCancelHeaderBtn;
  const openAgentsBtn = ctx.openAgentsBtn;
  const openSettingsBtn = ctx.openSettingsBtn;
  const collapseIslandBtn = ctx.collapseIslandBtn;
  const syncInteractionDataset = ctx.syncInteractionDataset;
  const renderTabsHeader = ctx.renderTabsHeader;
  const refreshIdlePill = ctx.refreshIdlePill;
  const updateSkinTopForFrame = ctx.updateSkinTopForFrame;
  const applySeasonalMode = ctx.applySeasonalMode;
  const applyMusicPulseVisual = ctx.applyMusicPulseVisual;
  const refreshRecordingUi = ctx.refreshRecordingUi;
  const refreshHomePlayerSlot = ctx.refreshHomePlayerSlot;
  const refreshHomeShortcutsSlot = ctx.refreshHomeShortcutsSlot;
  const refreshShelfTabSlot = ctx.refreshShelfTabSlot;
  const refreshNotesTabSlot = ctx.refreshNotesTabSlot;
  const refreshPhoneTabSlot = ctx.refreshPhoneTabSlot;
  const updateAgentsHeaderBtn = ctx.updateAgentsHeaderBtn;
  const refreshAgentsTabSlot = ctx.refreshAgentsTabSlot;
  const showAgentDecisionPrompt = ctx.showAgentDecisionPrompt;
  const isComposableTab = ctx.isComposableTab;
  const activeTabHasKind = ctx.activeTabHasKind;
  const loadControlSnapshot = ctx.loadControlSnapshot;
  const refreshChatTabSlot = ctx.refreshChatTabSlot;
  const refreshCalendarTabSlot = ctx.refreshCalendarTabSlot;
  const refreshTextToolsTabSlot = ctx.refreshTextToolsTabSlot;
  const pushTextUndoSnapshot = ctx.pushTextUndoSnapshot;
  const runTextTranslation = ctx.runTextTranslation;
  const refreshClipboardTabSlot = ctx.refreshClipboardTabSlot;
  const refreshWeatherTabSlot = ctx.refreshWeatherTabSlot;
  const syncPillLyricsTicker = ctx.syncPillLyricsTicker;
  const syncProgressTicker = ctx.syncProgressTicker;
  const patchWidgetsByKind = ctx.patchWidgetsByKind;
  const syncPillCurrencyScheduler = ctx.syncPillCurrencyScheduler;
  const syncSystemWidgetsTicker = ctx.syncSystemWidgetsTicker;
  const renderTabContent = ctx.renderTabContent;
  const loadLyricsForCurrentTrack = ctx.loadLyricsForCurrentTrack;
  const applyVisualConfig = ctx.applyVisualConfig;

  await listenConfigUpdated(async (updatedCfg) => {
    const langChanged = setLang(updatedCfg.language);
    ctx.config = updatedCfg;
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
      const g = ctx.controller.getCurrentGeometry();
      updateSkinTopForFrame(g.x, g.y, g.width, g.radius);
    }
    if (!updatedCfg.music_pulse) {
      applyMusicPulseVisual(0, 0);
    }
    ctx.controller.updateConfig(updatedCfg);

    if (
      updatedCfg.chat.active_provider_id !== GEMINI_API_PROVIDER_ID &&
      chatUi.activeProviderId !== GEMINI_API_PROVIDER_ID &&
      !updatedCfg.chat.providers.some((p) => p.id === chatUi.activeProviderId) &&
      updatedCfg.chat.providers.length > 0
    ) {
      chatUi.activeProviderId = updatedCfg.chat.providers[0].id;
    }

    const visTabs = getVisibleTabs(updatedCfg.tabs);
    if (!visTabs.some((t) => t.id === ctx.controller.getActiveTab()) && ctx.controller.getActiveTab() !== 'agents') {
      ctx.controller.setActiveTab(visTabs[0].id);
    }
    if (!visTabs.some((t) => t.id === 'chat') && !visTabs.some((t) => t.id === 'calendar')) {
      void hideChatWebviews();
    }
    renderTabsHeader(ctx.controller.getActiveTab());

    ctx.latestStats = await getSystemStats();
    syncPillLyricsTicker();
    syncPillCurrencyScheduler();
    refreshIdlePill();
    {
      const active = ctx.controller.getActiveTab();
      const nextSig = JSON.stringify(updatedCfg.tabs || {});
      const tabsChanged = nextSig !== ctx.lastTabsLayoutSig;
      ctx.lastTabsLayoutSig = nextSig;

      if (isComposableTab(active) && (tabsChanged || langChanged)) {
        renderTabContent(active);
        if (
          ctx.controller.getState() === 'expanded' &&
          activeTabHasKind(['pc_monitor', 'volume_mixer'])
        ) {
          void loadControlSnapshot(false);
        }
      } else if (ctx.controller.getState() === 'expanded') {
        if (active === 'clipboard') refreshClipboardTabSlot();
        else if (active === 'weather') refreshWeatherTabSlot();
        else if (active === 'chat') refreshChatTabSlot();
        else if (active === 'calendar') refreshCalendarTabSlot();
        else if (langChanged) renderTabContent(active);
      }
    }
  });

  await listenRecordingState((rec) => {
    ctx.latestRecording = rec;
    refreshRecordingUi();
  });

  await listenTimersUpdated((timers) => {
    ctx.latestTimers = timers;
    refreshIdlePill();
    if (ctx.controller.getState() === 'expanded' && ctx.controller.getActiveTab() === 'notes') {
      const activeEl = document.activeElement as HTMLElement | null;
      const typingInNotes =
        activeEl?.id === 'note-body-editor' ||
        activeEl?.id === 'note-title-input' ||
        activeEl?.id === 'note-folder-input';
      if (!typingInNotes) {
        refreshNotesTabSlot();
      }
    } else if (isComposableTab(ctx.controller.getActiveTab()) && activeTabHasKind(['quick_timers'])) {
      patchQuickTimersWidgets(tabContent, timers);
    }
  });

  await listenShelfUpdated((items) => {
    ctx.latestShelf = items;
    if (ctx.controller.getState() === 'expanded' && ctx.controller.getActiveTab() === 'shelf') {
      refreshShelfTabSlot();
    }
  });

  await listenShelfAdded((names) => {
    if (names.length > 0) {
      ctx.controller.showNotification({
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
    ctx.controller.showNotification({
      title: payload.is_reminder ? tr('Напоминание', 'Reminder') : tr('Таймер завершён', 'Timer finished'),
      subtitle: payload.label,
      actionLabel: tr('Ок', 'OK'),
      onAction: () => {},
      durationMs: 7000,
    });
  });

  await listenChatStatus((payload) => {
    chatUi.statuses[payload.provider_id] = payload;
    if (ctx.controller.getState() === 'expanded') {
      if (payload.provider_id === CALENDAR_PROVIDER_ID && ctx.controller.getActiveTab() === 'calendar') {
        refreshCalendarTabSlot();
      } else if (ctx.controller.getActiveTab() === 'chat') {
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
      if (ctx.controller.getActiveTab() === 'chat' && chatUi.activeProviderId === GEMINI_API_PROVIDER_ID) {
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
    ctx.latestWeather = weather;
    refreshIdlePill();
    if (ctx.controller.getState() === 'expanded' && ctx.controller.getActiveTab() === 'weather') {
      refreshWeatherTabSlot(true);
    } else if (isComposableTab(ctx.controller.getActiveTab()) && activeTabHasKind(['weather_mini'])) {
      patchWeatherMiniWidgets(
        tabContent,
        ctx.latestWeather,
        getVisibleTabs(ctx.config.tabs).some((t) => t.id === 'weather'),
      );
    }
  });

  await listenClipboardUpdated((entries) => {
    ctx.latestClipboard = entries;
    if (ctx.controller.getState() === 'expanded' && ctx.controller.getActiveTab() === 'clipboard') {
      refreshClipboardTabSlot(true);
    }
  });

  await listenClipboardCopied((payload) => {
    if (ctx.config.pill.show_copied_badge) {
      ctx.copiedBadgeActive = true;
      refreshIdlePill();
      if (ctx.copiedBadgeTimer !== null) window.clearTimeout(ctx.copiedBadgeTimer);
      ctx.copiedBadgeTimer = window.setTimeout(() => {
        ctx.copiedBadgeTimer = null;
        ctx.copiedBadgeActive = false;
        refreshIdlePill();
      }, 1000);
    }

    if (ctx.config.clipboard.show_copy_notification) {
      ctx.controller.showNotification({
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
      ctx.config.pill.show_privacy && payload.privacy.mic_active
        ? payload.privacy.mic_apps.join(', ') || tr('Микрофон', 'Microphone')
        : '';
    if (!nextKey) {
      ctx.prevMicAppsKey = '';
      ctx.micAppLabel = null;
      if (ctx.micAppTimer !== null) {
        window.clearTimeout(ctx.micAppTimer);
        ctx.micAppTimer = null;
      }
      return;
    }
    if (nextKey !== ctx.prevMicAppsKey) {
      ctx.prevMicAppsKey = nextKey;
      ctx.micAppLabel = nextKey;
      if (ctx.micAppTimer !== null) window.clearTimeout(ctx.micAppTimer);
      ctx.micAppTimer = window.setTimeout(() => {
        ctx.micAppTimer = null;
        ctx.micAppLabel = null;
        refreshIdlePill();
      }, 1500);
    }
  };

  ctx.latestIndicators = await getPillIndicators().catch(() => EMPTY_INDICATORS);
  updateMicAppBadge(ctx.latestIndicators);
  refreshIdlePill();

  await listenIndicatorsUpdate((payload) => {
    ctx.latestIndicators = payload;
    updateMicAppBadge(payload);
    refreshIdlePill();
  });

  await listenWinNotification((payload) => {
    if (!ctx.config.pill.show_win_notifications) return;
    if (ctx.controller.getState() !== 'expanded') {
      ctx.unreadWinNotifs = Math.min(99, ctx.unreadWinNotifs + 1);
      refreshIdlePill();
    }
    ctx.controller.showNotification({
      title: payload.title || tr('Уведомление Windows', 'Windows Notification'),
      subtitle: payload.body || undefined,
      durationMs: 3800,
    });
  });

  await listenPhoneUpdated((items) => {
    phoneUi.status = { ...phoneUi.status, items };
    if (ctx.controller.getState() === 'expanded' && ctx.controller.getActiveTab() === 'phone') {
      refreshPhoneTabSlot();
    }
  });

  await listenPhoneReceived((payload) => {
    if (payload.kind === 'photo' || payload.kind === 'file') {
      const fpath = payload.file_path;
      ctx.controller.showNotification({
        title: payload.kind === 'photo' ? tr('Фото с телефона', 'Photo from phone') : tr('Файл с телефона', 'File from phone'),
        subtitle: payload.name,
        actionLabel: fpath ? tr('Открыть', 'Open') : undefined,
        onAction: fpath
          ? () => {
              ctx.controller.suppressExpand(1200);
              void openExternalTarget(fpath);
            }
          : undefined,
        durationMs: 5200,
      });
    } else if (payload.text) {
      const textVal = payload.text;
      const isLink = payload.kind === 'link';
      ctx.controller.showNotification({
        title: isLink ? tr('Ссылка с телефона', 'Link from phone') : tr('Текст с телефона', 'Text from phone'),
        subtitle: textVal.length > 54 ? `${textVal.slice(0, 53)}…` : textVal,
        actionLabel: isLink ? tr('Открыть', 'Open') : tr('Копировать', 'Copy'),
        onAction: () => {
          ctx.controller.suppressExpand(1200);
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
    ctx.controller.showNotification({
      title: payload.title,
      subtitle: payload.subtitle ?? undefined,
      actionLabel: openPath ? tr('Открыть', 'Open') : undefined,
      onAction: openPath
        ? () => {
            ctx.controller.suppressExpand(1200);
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
      ctx.controller.showNotification({
        title: tr('Текст не распознан', 'No text recognized'),
        subtitle: tr('Попробуйте выделить более чёткую область', 'Try selecting a clearer region'),
        durationMs: 2600,
      });
      return;
    }
    const recognized = payload.text;
    const oneLine = recognized.replace(/\s+/g, ' ').trim();
    const preview = oneLine.length > 52 ? `${oneLine.slice(0, 51)}…` : oneLine;

    ctx.controller.showNotification({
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

        if (ctx.controller.getActiveTab() === 'text') {
          refreshTextToolsTabSlot(false);
        } else {
          ctx.controller.setActiveTab('text');
        }
        ctx.controller.setPinnedOpen(true);
        window.setTimeout(() => ctx.controller.setPinnedOpen(false), 1400);
        void runTextTranslation();
      },
      durationMs: 5200,
    });
  });

  await listenQrResult((payload) => {
    if (!payload.text) {
      ctx.controller.showNotification({
        title: tr('QR-код не найден', 'QR code not found'),
        subtitle: tr('Выделите область вокруг кода плотнее', 'Select a tighter region around the QR code'),
        durationMs: 2600,
      });
      return;
    }
    ctx.controller.showNotification({
      title: tr('QR-код прочитан, в буфере', 'QR code read & copied'),
      subtitle: payload.text,
      actionLabel: payload.is_url ? tr('Открыть', 'Open') : undefined,
      onAction: payload.is_url
        ? () => {
            ctx.controller.suppressExpand(1200);
            void openExternalTarget(payload.text).catch((err) => {
              console.error('Failed to open QR url:', err);
            });
          }
        : undefined,
      durationMs: payload.is_url ? 5500 : 4200,
    });
  });

  await listenColorPicked((payload) => {
    ctx.controller.showNotification({
      title: `${tr('Цвет скопирован', 'Color copied')}: ${payload.hex}`,
      subtitle: payload.rgb,
      durationMs: 3200,
    });
  });

  await listenForceCollapse(() => {
    ctx.controller.forceIdle();
  });

  await listenSystemStats((stats) => {
    ctx.latestStats = stats;
    refreshIdlePill();
  });

  await listenVolume((volume) => {
    ctx.latestVolume = volume;
    if (ctx.controller.getState() === 'expanded' && isComposableTab(ctx.controller.getActiveTab())) {
      updateVolumeDom(volume, controlUi.draggingSlider);
      updateControlMasterVolumeDom(volume, controlUi.draggingSlider);
      const pct = volume.muted ? 0 : volume.level;
      tabContent.querySelectorAll<HTMLElement>('[data-wg-master-pct]').forEach((h) => {
        h.textContent = `${pct}%`;
      });
    } else if (ctx.controller.getState() === 'expanded' && ctx.controller.getActiveTab() === 'control') {
      updateControlMasterVolumeDom(volume, controlUi.draggingSlider);
    }
  });

  await listenShortcutsUpdated((shortcuts) => {
    ctx.latestShortcuts = shortcuts;
    if (ctx.controller.getState() === 'expanded' && isComposableTab(ctx.controller.getActiveTab())) {
      refreshHomeShortcutsSlot();
    }
  });

  await listenShortcutsAdded((names) => {
    if (names.length > 0) {
      ctx.controller.showNotification({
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
        ctx.shelfDragHover = true;
        ctx.fileDragHover = false;
        ctx.controller.setActiveTab('shelf');
      } else {
        ctx.fileDragHover = true;
        ctx.shelfDragHover = false;
        ctx.controller.setActiveTab('home');
      }
      ctx.controller.setPinnedOpen(true);
    } else {
      ctx.fileDragHover = false;
      ctx.shelfDragHover = false;
      ctx.controller.setPinnedOpen(false);
    }
    const dock = document.getElementById('shortcuts-dock');
    dock?.classList.toggle('is-drop-hover', ctx.fileDragHover);
    const shelfZone = document.getElementById('shelf-drop-zone');
    shelfZone?.classList.toggle('is-drop-hover', ctx.shelfDragHover);
  });

  ctx.agentsSnap = await getAgentsState().catch(() => EMPTY_AGENTS_SNAPSHOT);
  updateAgentsHeaderBtn();

  await listenAgentsUpdated((snap) => {
    ctx.agentsSnap = snap;
    updateAgentsHeaderBtn();
    refreshIdlePill();
    if (ctx.controller.getState() === 'expanded' && ctx.controller.getActiveTab() === 'agents') {
      refreshAgentsTabSlot();
    }
  });

  await listenAgentDecision((item) => {
    showAgentDecisionPrompt(item);
  });

  await listenAgentToast((ev) => {
    ctx.controller.showNotification({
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
    ctx.controller.showNotification({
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
    ctx.controller.refreshHitRegion();
    if (
      ctx.controller.getState() === 'expanded' &&
      (ctx.controller.getActiveTab() === 'chat' || ctx.controller.getActiveTab() === 'calendar')
    ) {
      void hideChatWebviews();
    }
  });

  await listenPowerTimerUpdated((st) => {
    systemWidgets.powerStatus = st;
    syncSystemWidgetsTicker();
    if (ctx.controller.getState() === 'expanded' && activeTabHasKind(['power_timer'])) {
      patchWidgetsByKind('power_timer');
    }
  });

  await listenAudioLevel(({ level, beat }) => {
    if (!ctx.config.music_pulse || !ctx.latestMedia.active || !ctx.latestMedia.is_playing) {
      applyMusicPulseVisual(0, 0);
      return;
    }
    applyMusicPulseVisual(level, beat);
    if (beat > 0.28) {
      ctx.controller.pulseBeatEdge(beat);
    }
  });

  await listenMediaState(async (media) => {
    const prevKey = ctx.lastTrackKey;
    const isTrackChanged = media.active && media.track_key !== prevKey;

    ctx.latestMedia = media.active ? media : EMPTY_MEDIA;
    if (isTrackChanged || !media.active) {
      ctx.lastTrackKey = ctx.latestMedia.track_key;
    }

    if (isTrackChanged || (media.active && media.thumbnail && prevKey === media.track_key)) {
      ctx.currentPalette = await extractCoverPalette(ctx.latestMedia.track_key, ctx.latestMedia.thumbnail);
    } else if (!media.active) {
      ctx.latestLyrics = null;
      ctx.currentPalette = await extractCoverPalette('', null);
    }

    refreshIdlePill();

    if (ctx.latestMedia.active) {
      renderCompactPlayer(compactSlot, ctx.latestMedia, ctx.currentPalette);
    }

    if (isTrackChanged) {
      ctx.latestLyrics = null;
      if (ctx.latestMedia.is_playing) {
        ctx.controller.showCompactMedia(2600);
      }
      void loadLyricsForCurrentTrack(ctx.latestMedia);
    }

    if (ctx.controller.getState() === 'expanded' && isComposableTab(ctx.controller.getActiveTab())) {
      if (activeTabHasKind(['player_mini'])) {
        patchMiniPlayerWidgets(tabContent, ctx.latestMedia, ctx.latestVolume, ctx.currentPalette);
      }
      const nextCardSig = [
        ctx.latestMedia.active ? 1 : 0,
        ctx.latestMedia.track_key,
        ctx.latestMedia.is_playing ? 1 : 0,
        ctx.latestMedia.title,
        ctx.latestMedia.artist,
        ctx.latestMedia.thumbnail ? ctx.latestMedia.thumbnail.length : 0,
        ctx.latestMedia.can_prev ? 1 : 0,
        ctx.latestMedia.can_next ? 1 : 0,
        ctx.latestMedia.can_seek ? 1 : 0,
        ctx.latestMedia.duration_ms,
      ].join('|');
      if (nextCardSig !== ctx.lastMediaCardSig) {
        ctx.lastMediaCardSig = nextCardSig;
        refreshHomePlayerSlot();
      } else {
        updatePlayerTimelineDom(ctx.latestMedia, ctx.latestLyrics);
      }
    }
    if (!ctx.latestMedia.active || !ctx.latestMedia.is_playing) {
      applyMusicPulseVisual(0, 0);
    }
    syncProgressTicker();
    syncPillLyricsTicker();
  });

}
