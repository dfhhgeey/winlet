import {
  tr,
} from '../core/i18n';
import {
  addTimer,
  cancelTimer,
  clearAgentsHistory,
  clearClipboardHistory,
  clearShelfItems,
  copyShelfFileToClipboard,
  copyTextToClipboard,
  deleteClipboardItem,
  geminiCancelGeneration,
  geminiPickImages,
  geminiReadClipboardImage,
  geminiSendMessage,
  installOpencodePlugin,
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
  resolveAgentDecision,
  revealShelfFile,
  setWindowFocusable,
  startPhoneServer,
  startVoiceTyping,
  stopPhoneServer,
  toggleAppSessionMute,
  toggleBluetoothRadio,
  toggleMute,
  togglePinClipboardItem,
  toggleWifiRadio,
  uninstallOpencodePlugin,
  updateChatConfig,
  updateClipboardConfig,
  updateWeatherConfig,
} from '../core/ipc';
import {
  CALENDAR_PROVIDER_ID,
  GEMINI_API_PROVIDER_ID,
  type GeminiImageAttachment,
} from '../core/types';
import {
  buildGoogleCalendarViewUrl,
  type CalendarViewId,
} from '../modules/calendar';
import {
  formatGeminiTranscript,
} from '../modules/chat';
import {
  patchControlLiveDom,
} from '../modules/control';
import {
  type ActionTileId,
} from '../modules/launcher';
import {
  patchWidgetsLiveDom,
} from '../modules/widgets';
import {
  extractPlainPreview,
  getFilteredNotes,
  sanitizeNoteHtml,
} from '../modules/notes';
import {
  applyTextTransform,
  type TextTransformId,
} from '../modules/text-tools';

export function handleCoreTabClick(
  ctx: any,
  target: HTMLElement,
  event: MouseEvent,
): boolean {
  const controlUi = ctx.controlUi as { snapshot: any; wifiBusy: boolean; btBusy: boolean; loading: boolean; error: string | null; draggingSlider: boolean };
  const phoneUi = ctx.phoneUi;
  const notesUi = ctx.notesUi;
  const weatherUi = ctx.weatherUi;
  const clipboardUi = ctx.clipboardUi;
  const chatUi = ctx.chatUi;
  const textToolsUi = ctx.textToolsUi;
  const tabContent = ctx.tabContent as HTMLElement;
  const refreshIdlePill = ctx.refreshIdlePill;
  const refreshShelfTabSlot = ctx.refreshShelfTabSlot;
  const refreshNotesTabSlot = ctx.refreshNotesTabSlot;
  const refreshControlTabSlot = ctx.refreshControlTabSlot;
  const refreshPhoneTabSlot = ctx.refreshPhoneTabSlot;
  const updateAgentsHeaderBtn = ctx.updateAgentsHeaderBtn;
  const refreshAgentsTabSlot = ctx.refreshAgentsTabSlot;
  const isComposableTab = ctx.isComposableTab;
  const loadControlSnapshot = ctx.loadControlSnapshot;
  const pollControlLive = ctx.pollControlLive;
  const scheduleNotesSave = ctx.scheduleNotesSave;
  const saveNotesImmediately = ctx.saveNotesImmediately;
  const getActiveNote = ctx.getActiveNote;
  const createNewNote = ctx.createNewNote;
  const refreshChatTabSlot = ctx.refreshChatTabSlot;
  const refreshCalendarTabSlot = ctx.refreshCalendarTabSlot;
  const measureCalendarHostRect = ctx.measureCalendarHostRect;
  const syncActiveCalendarWebview = ctx.syncActiveCalendarWebview;
  const setChatFeedback = ctx.setChatFeedback;
  const measureChatHostRect = ctx.measureChatHostRect;
  const syncActiveChatWebview = ctx.syncActiveChatWebview;
  const refreshTextToolsTabSlot = ctx.refreshTextToolsTabSlot;
  const setTextToolsStatus = ctx.setTextToolsStatus;
  const applyEditorTextChange = ctx.applyEditorTextChange;
  const undoLastTextAction = ctx.undoLastTextAction;
  const runTextTranslation = ctx.runTextTranslation;
  const refreshClipboardTabSlot = ctx.refreshClipboardTabSlot;
  const closeCityPicker = ctx.closeCityPicker;
  const openCityPicker = ctx.openCityPicker;
  const handleActionTileClick = ctx.handleActionTileClick;
  const updateCustomDockItems = ctx.updateCustomDockItems as (wid: string, fn: (items: any[]) => any[]) => Promise<void>;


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
        ctx.agentsSnap = snap;
        refreshAgentsTabSlot();
        updateAgentsHeaderBtn();
        refreshIdlePill();
      });
      return true;
    }

    if (target.closest('#btn-agent-copy-ag-hook')) {
      void phoneCopyText(ctx.agentsSnap.antigravity_hook_cmd).then(() => {
        ctx.controller.showNotification({
          title: tr('Команда хука скопирована', 'Hook command copied'),
          subtitle: tr('Готово для вставки в Antigravity / PowerShell', 'Ready to paste into Antigravity / PowerShell'),
          durationMs: 1200,
        });
      });
      return true;
    }

    if (target.closest('#btn-agent-oc-install')) {
      void installOpencodePlugin()
        .then((snap) => {
          ctx.agentsSnap = snap;
          refreshAgentsTabSlot();
          ctx.controller.showNotification({
            title: tr('Плагин OpenCode установлен', 'OpenCode plugin installed'),
            subtitle: tr('Перезапустите OpenCode для активации', 'Restart OpenCode to activate'),
            durationMs: 2400,
          });
        })
        .catch((err) => {
          ctx.controller.showNotification({
            title: tr('Ошибка установки плагина', 'Plugin installation error'),
            subtitle: String(err),
            durationMs: 2800,
          });
        });
      return true;
    }

    if (target.closest('#btn-agent-oc-uninstall')) {
      void uninstallOpencodePlugin().then((snap) => {
        ctx.agentsSnap = snap;
        refreshAgentsTabSlot();
        ctx.controller.showNotification({
          title: tr('Плагин OpenCode удалён', 'OpenCode plugin removed'),
          durationMs: 1600,
        });
      });
      return true;
    }

    if (target.closest('#btn-agent-clear-hist')) {
      void clearAgentsHistory().then((snap) => {
        ctx.agentsSnap = snap;
        refreshAgentsTabSlot();
        updateAgentsHeaderBtn();
        refreshIdlePill();
      });
      return true;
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
          ctx.controller.showNotification({
            title: tr('Ошибка сервера телефона', 'Phone server error'),
            subtitle: String(err),
            durationMs: 3200,
          });
        })
        .finally(() => {
          phoneUi.busy = false;
          if (ctx.controller.getActiveTab() === 'phone') refreshPhoneTabSlot();
        });
      return true;
    }

    if (target.closest('#btn-phone-copy-url') && phoneUi.status.url) {
      void phoneCopyText(phoneUi.status.url).then(() => {
        ctx.controller.showNotification({
          title: tr('Ссылка скопирована', 'Link copied'),
          subtitle: phoneUi.status.url ?? undefined,
          durationMs: 1000,
        });
      });
      return true;
    }

    if (target.closest('#btn-phone-open-dir')) {
      void phoneOpenReceiveDir().catch((err) => console.error('Open phone dir error:', err));
      return true;
    }

    if (target.closest('#btn-phone-send-files')) {
      ctx.controller.setPinnedOpen(true);
      void phonePickAndShareFiles()
        .then((items) => {
          phoneUi.status = { ...phoneUi.status, items };
          refreshPhoneTabSlot();
        })
        .finally(() => ctx.controller.setPinnedOpen(false));
      return true;
    }

    if (target.closest('#btn-phone-send-clip')) {
      void phoneShareClipboard()
        .then((items) => {
          phoneUi.status = { ...phoneUi.status, items };
          refreshPhoneTabSlot();
        })
        .catch((err) => {
          ctx.controller.showNotification({
            title: tr('Буфер пуст', 'Clipboard is empty'),
            subtitle: String(err),
            durationMs: 2400,
          });
        });
      return true;
    }

    if (target.closest('#btn-phone-send-shelf')) {
      void phoneShareFromShelf()
        .then((items) => {
          phoneUi.status = { ...phoneUi.status, items };
          refreshPhoneTabSlot();
        })
        .catch((err) => {
          ctx.controller.showNotification({
            title: tr('Полка пуста', 'Shelf is empty'),
            subtitle: String(err),
            durationMs: 2400,
          });
        });
      return true;
    }

    if (target.closest('#btn-phone-clear')) {
      void phoneClearItems().then((items) => {
        phoneUi.status = { ...phoneUi.status, items };
        refreshPhoneTabSlot();
      });
      return true;
    }

    if (target.closest('#btn-phone-send-text')) {
      const txt = phoneUi.draftText.trim();
      if (!txt) return true;
      void phoneShareText(txt)
        .then((items) => {
          phoneUi.draftText = '';
          phoneUi.status = { ...phoneUi.status, items };
          refreshPhoneTabSlot();
        })
        .catch((err) => console.error('Phone send text error:', err));
      return true;
    }

    const phCopyBtn = target.closest<HTMLButtonElement>('[data-phone-copy-text]');
    if (phCopyBtn && phCopyBtn.dataset.phoneCopyText !== undefined) {
      void phoneCopyText(phCopyBtn.dataset.phoneCopyText).then(() => {
        ctx.controller.showNotification({
          title: tr('Скопировано в буфер', 'Copied to clipboard'),
          durationMs: 1000,
        });
      });
      return true;
    }

    const phOpenBtn = target.closest<HTMLButtonElement>('[data-phone-open]');
    if (phOpenBtn && phOpenBtn.dataset.phoneOpen) {
      void openExternalTarget(phOpenBtn.dataset.phoneOpen).catch((err) =>
        console.error('Phone open error:', err),
      );
      return true;
    }

    const phRevealBtn = target.closest<HTMLButtonElement>('[data-phone-reveal]');
    if (phRevealBtn && phRevealBtn.dataset.phoneReveal) {
      void revealShelfFile(phRevealBtn.dataset.phoneReveal).catch((err) =>
        console.error('Phone reveal error:', err),
      );
      return true;
    }

    const phRemoveBtn = target.closest<HTMLButtonElement>('[data-phone-remove]');
    if (phRemoveBtn && phRemoveBtn.dataset.phoneRemove) {
      void phoneRemoveItem(phRemoveBtn.dataset.phoneRemove).then((items) => {
        phoneUi.status = { ...phoneUi.status, items };
        refreshPhoneTabSlot();
      });
      return true;
    }

    // -5. Вкладка «Управление»: Wi-Fi, Bluetooth, яркость и микшер громкости приложений
    if (target.closest('#btn-ctrl-refresh')) {
      void loadControlSnapshot(false);
      return true;
    }

    if (target.closest('#btn-ctrl-mixer-refresh')) {
      void pollControlLive();
      return true;
    }

    const ctrlSettingsBtn = target.closest<HTMLButtonElement>('[data-ctrl-settings]');
    if (ctrlSettingsBtn && ctrlSettingsBtn.dataset.ctrlSettings) {
      event.stopPropagation();
      void openWindowsSettings(ctrlSettingsBtn.dataset.ctrlSettings).catch((err) => {
        ctx.controller.showNotification({
          title: tr('Не удалось открыть параметры', 'Failed to open Settings'),
          subtitle: String(err),
          durationMs: 2600,
        });
      });
      return true;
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
            ctx.controller.showNotification({
              title: tr('Ошибка Wi-Fi', 'Wi-Fi error'),
              subtitle: String(err),
              durationMs: 2800,
            });
          })
          .finally(() => {
            controlUi.wifiBusy = false;
            if (ctx.controller.getActiveTab() === 'control') refreshControlTabSlot();
          });
        return true;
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
            ctx.controller.showNotification({
              title: tr('Ошибка Bluetooth', 'Bluetooth error'),
              subtitle: String(err),
              durationMs: 2800,
            });
          })
          .finally(() => {
            controlUi.btBusy = false;
            if (ctx.controller.getActiveTab() === 'control') refreshControlTabSlot();
          });
        return true;
      }
      return true;
    }

    if (target.closest('#btn-ctrl-master-mute')) {
      void toggleMute();
      return true;
    }

    const appMuteBtn = target.closest<HTMLButtonElement>('[data-ctrl-app-mute]');
    if (appMuteBtn && appMuteBtn.dataset.ctrlAppMute) {
      const key = appMuteBtn.dataset.ctrlAppMute;
      void toggleAppSessionMute(key)
        .then((muted) => {
          const item = controlUi.snapshot?.sessions.find((s: any) => s.key === key);
          if (item) {
            item.muted = muted;
            if (controlUi.snapshot && ctx.controller.getActiveTab() === 'control') {
              patchControlLiveDom(controlUi.snapshot.load, controlUi.snapshot.sessions, false);
            } else if (controlUi.snapshot && isComposableTab(ctx.controller.getActiveTab())) {
              patchWidgetsLiveDom(tabContent, { sessions: controlUi.snapshot.sessions });
            }
          }
        })
        .catch((err) => console.error('App mute error:', err));
      return true;
    }

    // -4. Вкладка «Полка»: добавление, копирование, показать в папке, удаление, очистка
    if (target.closest('#btn-shelf-add')) {
      ctx.controller.setPinnedOpen(true);
      void pickAndAddShelfFiles()
        .then((added) => {
          if (added.length > 0) {
            ctx.controller.showNotification({
              title:
                added.length === 1
                  ? tr('Файл на Полке', 'File on Shelf')
                  : tr(`На Полку добавлено: ${added.length}`, `Added to Shelf: ${added.length}`),
              subtitle: added.map((a) => a.name).join(', '),
              durationMs: 2400,
            });
          }
        })
        .finally(() => ctx.controller.setPinnedOpen(false));
      return true;
    }

    if (target.closest('#btn-shelf-clear')) {
      void clearShelfItems().then((updated) => {
        ctx.latestShelf = updated;
        refreshShelfTabSlot();
      });
      return true;
    }

    const shelfCopyBtn = target.closest<HTMLButtonElement>('[data-shelf-copy]');
    if (shelfCopyBtn && shelfCopyBtn.dataset.shelfCopy) {
      event.stopPropagation();
      void copyShelfFileToClipboard(shelfCopyBtn.dataset.shelfCopy)
        .then(() => {
          ctx.controller.showNotification({
            title: tr('Файл скопирован в буфер', 'File copied to clipboard'),
            subtitle: tr('Можно вставить по Ctrl+V', 'Ready to paste with Ctrl+V'),
            durationMs: 2200,
          });
        })
        .catch((err) => {
          ctx.controller.showNotification({
            title: tr('Не удалось скопировать файл', 'Failed to copy file'),
            subtitle: String(err),
            durationMs: 2600,
          });
        });
      return true;
    }

    const shelfRevBtn = target.closest<HTMLButtonElement>('[data-shelf-reveal]');
    if (shelfRevBtn && shelfRevBtn.dataset.shelfReveal) {
      event.stopPropagation();
      void revealShelfFile(shelfRevBtn.dataset.shelfReveal);
      return true;
    }

    const shelfRemBtn = target.closest<HTMLButtonElement>('[data-shelf-remove]');
    if (shelfRemBtn && shelfRemBtn.dataset.shelfRemove) {
      event.stopPropagation();
      void removeShelfItem(shelfRemBtn.dataset.shelfRemove).then((updated) => {
        ctx.latestShelf = updated;
        refreshShelfTabSlot();
      });
      return true;
    }

    // -3. Вкладка «Заметки»: папки, заметки, форматирование, таймеры и напоминания
    if (notesUi.reminderMenuOpen && !target.closest('.notes-rem-wrap')) {
      notesUi.reminderMenuOpen = false;
      if (ctx.controller.getActiveTab() === 'notes') {
        refreshNotesTabSlot();
      }
    }

    const folderBtn = target.closest<HTMLButtonElement>('[data-note-folder]');
    if (folderBtn && folderBtn.dataset.noteFolder) {
      notesUi.activeFolderId = folderBtn.dataset.noteFolder;
      const list = getFilteredNotes(ctx.latestNotes, notesUi.activeFolderId);
      notesUi.activeNoteId = list[0]?.id ?? null;
      notesUi.reminderMenuOpen = false;
      refreshNotesTabSlot();
      return true;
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
      return true;
    }

    if (target.closest('#btn-note-folder-cancel')) {
      notesUi.addingFolder = false;
      refreshNotesTabSlot();
      return true;
    }

    if (target.closest('#btn-note-folder-save')) {
      const inp = document.getElementById('note-folder-input') as HTMLInputElement | null;
      const name = inp?.value.trim() ?? '';
      if (name) {
        const id = `fld_${Date.now()}`;
        ctx.latestNotes.folders.push({ id, name });
        notesUi.activeFolderId = id;
        notesUi.activeNoteId = null;
        saveNotesImmediately();
      }
      notesUi.addingFolder = false;
      refreshNotesTabSlot();
      return true;
    }

    if (target.closest('#btn-note-new') || target.closest('#btn-note-create-empty')) {
      createNewNote();
      return true;
    }

    const selectNoteBtn = target.closest<HTMLButtonElement>('[data-note-select]');
    if (selectNoteBtn && selectNoteBtn.dataset.noteSelect) {
      notesUi.activeNoteId = selectNoteBtn.dataset.noteSelect;
      notesUi.reminderMenuOpen = false;
      refreshNotesTabSlot();
      return true;
    }

    if (target.closest('#btn-note-pin')) {
      const cur = getActiveNote();
      if (cur) {
        cur.pinned = !cur.pinned;
        saveNotesImmediately();
        refreshNotesTabSlot();
      }
      return true;
    }

    if (target.closest('#btn-note-delete')) {
      const cur = getActiveNote();
      if (cur) {
        ctx.latestNotes.notes = ctx.latestNotes.notes.filter((n: any) => n.id !== cur.id);
        const nextList = getFilteredNotes(ctx.latestNotes, notesUi.activeFolderId);
        notesUi.activeNoteId = nextList[0]?.id ?? null;
        saveNotesImmediately();
        refreshNotesTabSlot();
      }
      return true;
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
      return true;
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
      return true;
    }

    const tmrPresetBtn = target.closest<HTMLButtonElement>('[data-note-timer-min]');
    if (tmrPresetBtn && tmrPresetBtn.dataset.noteTimerMin) {
      const mins = Number(tmrPresetBtn.dataset.noteTimerMin);
      const cur = getActiveNote();
      const label = cur?.title?.trim() || `${tr('Таймер', 'Timer')} ${mins} ${tr('мин', 'min')}`;
      void addTimer(label, mins * 60, false);
      return true;
    }

    if (target.closest('#btn-note-timer-custom')) {
      const inp = document.getElementById('note-timer-mins') as HTMLInputElement | null;
      const mins = Math.max(1, Math.min(360, Number(inp?.value || notesUi.customMinutes || '10')));
      const cur = getActiveNote();
      const label = cur?.title?.trim() || `${tr('Таймер', 'Timer')} ${mins} ${tr('мин', 'min')}`;
      void addTimer(label, mins * 60, false);
      return true;
    }

    const cancelTmrBtn = target.closest<HTMLButtonElement>('[data-note-cancel-timer]');
    if (cancelTmrBtn && cancelTmrBtn.dataset.noteCancelTimer) {
      event.stopPropagation();
      void cancelTimer(cancelTmrBtn.dataset.noteCancelTimer);
      return true;
    }

    if (target.closest('#btn-note-remind-toggle')) {
      notesUi.reminderMenuOpen = !notesUi.reminderMenuOpen;
      refreshNotesTabSlot();
      return true;
    }

    const remPresetBtn = target.closest<HTMLButtonElement>('[data-note-remind-min]');
    if (remPresetBtn && remPresetBtn.dataset.noteRemindMin) {
      const mins = Number(remPresetBtn.dataset.noteRemindMin);
      const cur = getActiveNote();
      const label = cur?.title?.trim() || cur?.plain_preview || tr('Напоминание', 'Reminder');
      notesUi.reminderMenuOpen = false;
      void addTimer(label, mins * 60, true);
      refreshNotesTabSlot();
      return true;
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
      return true;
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

      void geminiSendMessage(reqId, historyToSend, ctx.config.chat.gemini_model).catch((err) => {
        if (chatUi.geminiRequestId === reqId) {
          chatUi.geminiStreaming = false;
          chatUi.geminiRequestId = null;
          chatUi.geminiError = String(err);
          const last = chatUi.geminiMessages[chatUi.geminiMessages.length - 1];
          if (last && last.role === 'model' && !last.text) {
            chatUi.geminiMessages = chatUi.geminiMessages.slice(0, -1);
          }
          if (ctx.controller.getActiveTab() === 'chat' && chatUi.activeProviderId === GEMINI_API_PROVIDER_ID) {
            refreshChatTabSlot();
          }
        }
      });
    };

    if (target.closest('#btn-chat-open-settings')) {
      void openSettingsWindow();
      return true;
    }

    if (target.closest('#btn-chat-get-key')) {
      void openExternalTarget('https://aistudio.google.com/apikey');
      return true;
    }

    if (target.closest('#btn-chat-gemini-model-menu')) {
      chatUi.geminiModelMenuOpen = !chatUi.geminiModelMenuOpen;
      refreshChatTabSlot();
      return true;
    }

    const gemModelBtn = target.closest<HTMLButtonElement>('[data-gemini-model]');
    if (gemModelBtn && gemModelBtn.dataset.geminiModel) {
      const model = gemModelBtn.dataset.geminiModel;
      chatUi.geminiModelMenuOpen = false;
      void updateChatConfig({ ...ctx.config.chat, gemini_model: model }).then((updated) => {
        ctx.config = updated;
        ctx.controller.updateConfig(updated);
        refreshChatTabSlot();
      });
      return true;
    }

    if (chatUi.geminiModelMenuOpen && !target.closest('.chat-gemini-model-wrap')) {
      chatUi.geminiModelMenuOpen = false;
      refreshChatTabSlot();
    }

    if (target.closest('#btn-chat-copy-all')) {
      const transcript = formatGeminiTranscript(chatUi.geminiMessages);
      if (!transcript) {
        setChatFeedback('info', tr('Чат пуст', 'Chat is empty'));
        return true;
      }
      void copyTextToClipboard(transcript)
        .then(() => {
          setChatFeedback('success', tr('Чат скопирован', 'Chat copied'));
        })
        .catch((err) => {
          setChatFeedback('error', String(err));
        });
      return true;
    }

    if (target.closest('#btn-chat-gemini-attach')) {
      if (chatUi.geminiStreaming) return true;
      ctx.controller.setPinnedOpen(true);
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
          ctx.controller.setPinnedOpen(false);
          const inp = document.getElementById('chat-gemini-input') as HTMLTextAreaElement | null;
          inp?.focus();
        });
      return true;
    }

    const gemRmImgBtn = target.closest<HTMLButtonElement>('[data-gemini-rm-img]');
    if (gemRmImgBtn && gemRmImgBtn.dataset.geminiRmImg !== undefined) {
      const idx = Number(gemRmImgBtn.dataset.geminiRmImg);
      if (!Number.isNaN(idx) && idx >= 0) {
        chatUi.geminiPendingImages = chatUi.geminiPendingImages.filter((_: any, i: number) => i !== idx);
        refreshChatTabSlot();
      }
      return true;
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
      return true;
    }

    if (target.closest('#btn-chat-gemini-send')) {
      sendGeminiPrompt();
      return true;
    }

    if (target.closest('#btn-chat-gemini-stop')) {
      chatUi.geminiStreaming = false;
      chatUi.geminiRequestId = null;
      void geminiCancelGeneration();
      refreshChatTabSlot();
      return true;
    }

    const chatProvBtn = target.closest<HTMLButtonElement>('[data-chat-provider]');
    if (chatProvBtn && chatProvBtn.dataset.chatProvider) {
      const nextId = chatProvBtn.dataset.chatProvider;
      if (nextId !== chatUi.activeProviderId) {
        chatUi.activeProviderId = nextId;
        const nextChatCfg = {
          ...ctx.config.chat,
          active_provider_id: nextId,
        };
        void updateChatConfig(nextChatCfg).then((updated) => {
          ctx.config = updated;
          ctx.controller.updateConfig(updated);
        });
      }
      refreshChatTabSlot();
      window.requestAnimationFrame(() => {
        void syncActiveChatWebview();
      });
      return true;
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
      return true;
    }

    if (target.closest('#btn-cal-reload') || target.closest('#btn-cal-retry')) {
      const rect = measureCalendarHostRect();
      if (rect) {
        void reloadChatWebview(CALENDAR_PROVIDER_ID, rect).catch(() => {
          void syncActiveCalendarWebview();
        });
      }
      return true;
    }

    if (target.closest('#btn-cal-open-ext') || target.closest('#btn-cal-open-ext-err')) {
      void openChatInBrowser(CALENDAR_PROVIDER_ID);
      return true;
    }

    if (target.closest('#btn-chat-reload') || target.closest('#btn-chat-retry')) {
      const rect = measureChatHostRect();
      if (rect) {
        void reloadChatWebview(chatUi.activeProviderId, rect).catch((err) => {
          setChatFeedback('error', String(err));
        });
      }
      return true;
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
        return true;
      }
      const rect = measureChatHostRect();
      if (rect) {
        void newChatWebview(chatUi.activeProviderId, rect)
          .then(() => setChatFeedback('info', tr('Новый чат', 'New chat')))
          .catch((err) => setChatFeedback('error', String(err)));
      }
      return true;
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
        return true;
      }
      void pasteClipboardIntoChat(chatUi.activeProviderId)
        .then(() => setChatFeedback('success', tr('Вставлено', 'Pasted')))
        .catch((err) => setChatFeedback('error', String(err)));
      return true;
    }

    if (target.closest('#btn-chat-browser') || target.closest('#btn-chat-error-browser')) {
      if (chatUi.activeProviderId === GEMINI_API_PROVIDER_ID) {
        void openExternalTarget('https://aistudio.google.com/');
        return true;
      }
      void openChatInBrowser(chatUi.activeProviderId).catch((err) => {
        setChatFeedback('error', String(err));
      });
      return true;
    }

    // -1. Вкладка «Текст»: перевод, языки, инструменты, OCR и нижняя панель действий
    if (textToolsUi.openLangMenu && !target.closest('.text-lang-wrap')) {
      textToolsUi.openLangMenu = null;
      if (ctx.controller.getActiveTab() === 'text') {
        refreshTextToolsTabSlot(true);
      }
    }

    const langToggleBtn = target.closest<HTMLButtonElement>('[data-lang-toggle]');
    if (langToggleBtn) {
      const kind = langToggleBtn.dataset.langToggle as 'source' | 'target';
      textToolsUi.openLangMenu = textToolsUi.openLangMenu === kind ? null : kind;
      refreshTextToolsTabSlot(false);
      return true;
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
      return true;
    }

    if (target.closest('#btn-text-lang-swap')) {
      if (textToolsUi.sourceLang !== 'auto' && textToolsUi.targetLang !== 'auto') {
        const tmp = textToolsUi.sourceLang;
        textToolsUi.sourceLang = textToolsUi.targetLang;
        textToolsUi.targetLang = tmp;
        textToolsUi.openLangMenu = null;
        refreshTextToolsTabSlot(false);
      }
      return true;
    }

    if (target.closest('#btn-text-translate')) {
      void runTextTranslation();
      return true;
    }

    if (target.closest('#btn-text-voice')) {
      const area = document.getElementById('text-tools-editor') as HTMLTextAreaElement | null;
      ctx.controller.setPinnedOpen(true);
      void setWindowFocusable(true).then(() => {
        area?.focus();
        void startVoiceTyping(false);
      });
      setTextToolsStatus({ kind: 'info', message: tr('Голосовой ввод Windows (Win+H) запущен — диктуйте', 'Windows voice typing (Win+H) started — speak now') }, 3600);
      window.setTimeout(() => ctx.controller.setPinnedOpen(false), 1800);
      return true;
    }

    if (target.closest('#btn-text-ocr')) {
      void handleActionTileClick('ocr');
      return true;
    }

    if (target.closest('#btn-text-undo')) {
      undoLastTextAction();
      return true;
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
      return true;
    }

    if (target.closest('#btn-text-copy')) {
      if (!textToolsUi.text) return true;
      void copyTextToClipboard(textToolsUi.text)
        .then(() => {
          setTextToolsStatus({ kind: 'success', message: tr('Результат скопирован в буфер', 'Result copied to clipboard') }, 2600);
        })
        .catch((err) => {
          setTextToolsStatus({ kind: 'error', message: String(err) }, 3600);
        });
      return true;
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
      return true;
    }

    if (target.closest('#btn-text-clear')) {
      if (!textToolsUi.text) return true;
      applyEditorTextChange('', { kind: 'info', message: tr('Поле очищено', 'Cleared') }, true, 2400);
      return true;
    }

    if (target.closest('#btn-text-paste-window')) {
      if (!textToolsUi.text) return true;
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
      return true;
    }

    // 0. Буфер обмена: поиск, настройки уведомлений, очистка, закрепление, удаление, вставка
    if (target.closest('#btn-clipboard-search-clear')) {
      clipboardUi.query = '';
      refreshClipboardTabSlot(true);
      return true;
    }

    if (target.closest('#btn-clipboard-notif-toggle')) {
      const nextClipboardCfg = {
        ...ctx.config.clipboard,
        show_copy_notification: !ctx.config.clipboard.show_copy_notification,
      };
      void updateClipboardConfig(nextClipboardCfg).then((updated) => {
        ctx.config = updated;
        ctx.controller.updateConfig(updated);
        refreshClipboardTabSlot();
      });
      return true;
    }

    if (target.closest('#btn-clipboard-clear')) {
      void clearClipboardHistory(false).then((updated) => {
        ctx.latestClipboard = updated;
        refreshClipboardTabSlot();
      });
      return true;
    }

    const clipOpenBtn = target.closest<HTMLButtonElement>('[data-clipboard-open]');
    if (clipOpenBtn) {
      event.stopPropagation();
      const filePath = clipOpenBtn.dataset.clipboardOpen;
      if (filePath) {
        void openExternalTarget(filePath).catch((err) => {
          ctx.controller.showNotification({
            title: tr('Не удалось открыть запись', 'Failed to open item'),
            subtitle: String(err),
            durationMs: 2600,
          });
        });
      }
      return true;
    }

    const clipPinBtn = target.closest<HTMLButtonElement>('[data-clipboard-pin]');
    if (clipPinBtn) {
      event.stopPropagation();
      const id = clipPinBtn.dataset.clipboardPin;
      if (id) {
        void togglePinClipboardItem(id).then((updated) => {
          ctx.latestClipboard = updated;
          refreshClipboardTabSlot();
        });
      }
      return true;
    }

    const clipDelBtn = target.closest<HTMLButtonElement>('[data-clipboard-delete]');
    if (clipDelBtn) {
      event.stopPropagation();
      const id = clipDelBtn.dataset.clipboardDelete;
      if (id) {
        void deleteClipboardItem(id).then((updated) => {
          ctx.latestClipboard = updated;
          refreshClipboardTabSlot();
        });
      }
      return true;
    }

    const clipCard = target.closest<HTMLElement>('[data-clipboard-id]');
    if (clipCard) {
      const id = clipCard.dataset.clipboardId;
      if (id) {
        void pasteClipboardItem(id).catch((err) => {
          ctx.controller.showNotification({
            title: tr('Не удалось вставить', 'Failed to paste'),
            subtitle: String(err),
            durationMs: 2600,
          });
        });
      }
      return true;
    }

    // 1. Погода: выбор города, авто по IP и обновление
    if (target.closest('#btn-weather-city-toggle') || target.closest('#btn-weather-city-search-icon')) {
      if (weatherUi.cityPickerOpen) {
        closeCityPicker();
      } else {
        openCityPicker();
      }
      return true;
    }

    if (target.closest('#btn-weather-city-close')) {
      closeCityPicker();
      return true;
    }

    if (target.closest('#btn-weather-refresh')) {
      const btn = target.closest<HTMLElement>('#btn-weather-refresh');
      btn?.classList.add('is-spinning');
      void refreshWeather().finally(() => {
        window.setTimeout(() => btn?.classList.remove('is-spinning'), 600);
      });
      return true;
    }

    if (target.closest('#btn-weather-auto-ip')) {
      const nextWeatherCfg = {
        ...ctx.config.weather,
        auto_location: true,
      };
      closeCityPicker();
      void updateWeatherConfig(nextWeatherCfg).then((updated) => {
        ctx.config = updated;
        ctx.controller.updateConfig(updated);
      });
      return true;
    }

    const cityBtn = target.closest<HTMLButtonElement>('[data-city-idx]');
    if (cityBtn) {
      const idx = Number(cityBtn.dataset.cityIdx ?? '-1');
      const city = weatherUi.searchResults[idx];
      if (city) {
        const nextWeatherCfg = {
          ...ctx.config.weather,
          auto_location: false,
          manual_city: city.name,
          manual_lat: city.latitude,
          manual_lon: city.longitude,
        };
        weatherUi.searchQuery = '';
        weatherUi.searchResults = [];
        closeCityPicker();
        void updateWeatherConfig(nextWeatherCfg).then((updated) => {
          ctx.config = updated;
          ctx.controller.updateConfig(updated);
        });
      }
      return true;
    }

    // 2. Кнопка «+» добавления ярлыка (общий или тематический док)
    const customDockAdd = target.closest<HTMLButtonElement>('[data-custom-dock-add]');
    if (customDockAdd && customDockAdd.dataset.customDockAdd) {
      const dockWidgetId = customDockAdd.dataset.customDockAdd;
      ctx.controller.setPinnedOpen(true);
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
          ctx.controller.setPinnedOpen(false);
        });
      return true;
    }

    if (target.closest('#btn-add-shortcut')) {
      ctx.controller.setPinnedOpen(true);
      void pickAndAddShortcut()
        .then((added) => {
          if (added) {
            ctx.controller.showNotification({
              title: tr('Ярлык добавлен', 'Shortcut added'),
              subtitle: added.name,
              durationMs: 2400,
            });
          }
        })
        .finally(() => {
          ctx.controller.setPinnedOpen(false);
        });
      return true;
    }

    // 3. Плитки-действия на «Главной»
    const actionBtn = target.closest<HTMLButtonElement>('[data-action-tile]');
    if (actionBtn) {
      const tileId = actionBtn.dataset.actionTile as ActionTileId | undefined;
      if (tileId) {
        void handleActionTileClick(tileId);
      }
      return true;
    }


  return false;
}
