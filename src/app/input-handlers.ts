import {
  tr,
} from '../core/i18n';
import {
  searchWeatherCities,
  setAppSessionVolume,
  setMonitorBrightness,
  setVolume,
  setWindowFocusable,
} from '../core/ipc';
import {
  type GeminiImageAttachment,
} from '../core/types';
import {
  extractPlainPreview,
  sanitizeNoteHtml,
} from '../modules/notes';
import {
  formatTextStatsLabel,
} from '../modules/text-tools';

export function bindTabInputHandlers(ctx: any): void {
  const controlBrightnessTimers = ctx.controlBrightnessTimers;
  const controlAppVolTimers = ctx.controlAppVolTimers;
  const controlUi = ctx.controlUi as { snapshot: any; wifiBusy: boolean; btBusy: boolean; loading: boolean; error: string | null; draggingSlider: boolean };
  const systemWidgets = ctx.systemWidgets;
  const extraWidgets = ctx.extraWidgets;
  const ambientEngine = ctx.ambientEngine;
  const phoneUi = ctx.phoneUi;
  const notesUi = ctx.notesUi;
  const weatherUi = ctx.weatherUi;
  const clipboardUi = ctx.clipboardUi;
  const chatUi = ctx.chatUi;
  const textToolsUi = ctx.textToolsUi;
  const tabContent = ctx.tabContent as HTMLElement;
  const refreshNotesTabSlot = ctx.refreshNotesTabSlot;
  const scheduleNotesSave = ctx.scheduleNotesSave;
  const getActiveNote = ctx.getActiveNote;
  const refreshChatTabSlot = ctx.refreshChatTabSlot;
  const setChatFeedback = ctx.setChatFeedback;
  const refreshTextToolsTabSlot = ctx.refreshTextToolsTabSlot;
  const undoLastTextAction = ctx.undoLastTextAction;
  const refreshClipboardTabSlot = ctx.refreshClipboardTabSlot;
  const refreshWeatherTabSlot = ctx.refreshWeatherTabSlot;
  const mutateWidgetData = ctx.mutateWidgetData as (wid: string, fn: (w: any) => void, opts?: any) => void;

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
      if (ctx.citySearchTimer !== null) {
        window.clearTimeout(ctx.citySearchTimer);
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
      ctx.citySearchTimer = window.setTimeout(() => {
        ctx.citySearchTimer = null;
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
            if (weatherUi.cityPickerOpen && ctx.controller.getActiveTab() === 'weather') {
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
      const mon = controlUi.snapshot?.monitors.find((m: any) => m.id === monId);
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
      const item = controlUi.snapshot?.sessions.find((s: any) => s.key === key);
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
        ctx.controller.showNotification({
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
}
