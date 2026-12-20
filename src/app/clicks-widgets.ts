import {
  tr,
} from '../core/i18n';
import {
  addTimer,
  copyTextToClipboard,
  getVolume,
  mediaNext,
  mediaPlayPause,
  mediaPrev,
  openExternalTarget,
  openSettingsWindow,
  refreshWeather,
  setWindowFocusable,
  toggleMute,
  widgetsCancelPowerTimer,
  widgetsCleanTempFiles,
  widgetsEmptyRecycleBin,
  widgetsGetCleanupStats,
  widgetsGetGpuStatus,
  widgetsGetLocalPorts,
  widgetsGetTopProcesses,
  widgetsKillProcess,
  widgetsListAudioOutputs,
  widgetsSetAudioOutput,
  widgetsStartPowerTimer,
  widgetsRunMacro,
  widgetsGetSteamHub,
} from '../core/ipc';
import {
  TabId,
} from '../core/types';
import {
  updateControlMasterVolumeDom,
} from '../modules/control';
import {
  formatBytesCompact,
  generateRandomSecret,
  getBookmarksFromWidget,
  getHabitsFromWidget,
  getLocalTodayIso,
  getLocalYesterdayIso,
  getMacrosFromWidget,
  getTalliesFromWidget,
  getTodosFromWidget,
  patchSingleWidgetCard,
  type AmbientTrackId,
} from '../modules/widgets';
import {
  updateVolumeDom,
} from '../modules/media';
import {
  extractPlainPreview,
} from '../modules/notes';

export function handleWidgetTabClick(
  ctx: any,
  target: HTMLElement,
): boolean {
  const countdownEditingIds = ctx.countdownEditingIds;
  const randomResults = ctx.randomResults;
  const systemWidgets = ctx.systemWidgets;
  const extraWidgets = ctx.extraWidgets;
  const ambientEngine = ctx.ambientEngine;
  const notesUi = ctx.notesUi;
  const tabContent = ctx.tabContent as HTMLElement;
  const isComposableTab = ctx.isComposableTab;
  const activeTabHasKind = ctx.activeTabHasKind;
  const loadControlSnapshot = ctx.loadControlSnapshot;
  const saveNotesImmediately = ctx.saveNotesImmediately;
  const buildWidgetsContext = ctx.buildWidgetsContext;
  const patchWidgetsByKind = ctx.patchWidgetsByKind;
  const refreshCurrencyData = ctx.refreshCurrencyData;
  const syncSystemWidgetsTicker = ctx.syncSystemWidgetsTicker;
  const findWidgetInTabs = ctx.findWidgetInTabs;
  const mutateWidgetData = ctx.mutateWidgetData as (wid: string, fn: (w: any) => void, rerender?: boolean, msg?: string) => void;
  const getOrInitEyeBreak = ctx.getOrInitEyeBreak;
  const syncEyeBreakTicker = ctx.syncEyeBreakTicker;
  const renderTabContent = ctx.renderTabContent;

    // 3b. Действия виджетов на «Главной» и своих вкладках
    if (target.closest('#btn-wg-open-settings')) {
      void openSettingsWindow();
      return true;
    }

    const wgMediaBtn = target.closest<HTMLButtonElement>('[data-wg-media]');
    if (wgMediaBtn && wgMediaBtn.dataset.wgMedia) {
      const act = wgMediaBtn.dataset.wgMedia;
      if (act === 'play') void mediaPlayPause();
      else if (act === 'next') void mediaNext();
      else if (act === 'prev') void mediaPrev();
      else if (act === 'mute') void toggleMute();
      return true;
    }

    if (target.closest('[data-wg-weather-refresh]')) {
      void refreshWeather();
      return true;
    }

    const wgGotoTab = target.closest<HTMLButtonElement>('[data-wg-goto-tab]');
    if (wgGotoTab && wgGotoTab.dataset.wgGotoTab) {
      ctx.controller.setActiveTab(wgGotoTab.dataset.wgGotoTab as TabId);
      return true;
    }

    const wgOpenNoteBtn = target.closest<HTMLButtonElement>('[data-wg-open-note]');
    if (wgOpenNoteBtn && wgOpenNoteBtn.dataset.wgOpenNote) {
      notesUi.activeNoteId = wgOpenNoteBtn.dataset.wgOpenNote;
      ctx.controller.setActiveTab('notes');
      return true;
    }

    const wgAppendBtn = target.closest<HTMLButtonElement>('[data-wg-note-append-btn]');
    if (wgAppendBtn && wgAppendBtn.dataset.wgNoteAppendBtn) {
      const noteId = wgAppendBtn.dataset.wgNoteAppendBtn;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-note-append-input="${CSS.escape(noteId)}"]`,
      );
      const line = (inp?.value || '').trim();
      const note = ctx.latestNotes.notes.find((n: any) => n.id === noteId);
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
        if (isComposableTab(ctx.controller.getActiveTab())) {
          renderTabContent(ctx.controller.getActiveTab());
        }
      }
      return true;
    }

    const wgTimerMin = target.closest<HTMLButtonElement>('[data-wg-timer-min]');
    if (wgTimerMin && wgTimerMin.dataset.wgTimerMin) {
      const mins = Number(wgTimerMin.dataset.wgTimerMin);
      if (mins > 0) {
        void addTimer(`${tr('Таймер', 'Timer')} ${mins} ${tr('мин', 'min')}`, mins * 60, false);
      }
      return true;
    }

    const wgTimerCustom = target.closest<HTMLButtonElement>('[data-wg-timer-custom]');
    if (wgTimerCustom && wgTimerCustom.dataset.wgTimerCustom) {
      const wid = wgTimerCustom.dataset.wgTimerCustom;
      const inp = tabContent.querySelector<HTMLInputElement>(
        `[data-wg-timer-input="${CSS.escape(wid)}"]`,
      );
      const mins = Math.max(1, Math.min(360, Number(inp?.value || '15')));
      void addTimer(`${tr('Таймер', 'Timer')} ${mins} ${tr('мин', 'min')}`, mins * 60, false);
      return true;
    }

    const wgOpenPath = target.closest<HTMLButtonElement>('[data-wg-open-path]');
    if (wgOpenPath && wgOpenPath.dataset.wgOpenPath) {
      void openExternalTarget(wgOpenPath.dataset.wgOpenPath);
      return true;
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
      return true;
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
      return true;
    }

    const todoClear = target.closest<HTMLButtonElement>('[data-wg-todo-clear]');
    if (todoClear && todoClear.dataset.wgTodoClear) {
      const wid = todoClear.dataset.wgTodoClear;
      mutateWidgetData(wid, (w) => {
        const items = getTodosFromWidget(w).filter((it) => !it.done);
        w.settings = { ...(w.settings || {}), items };
      });
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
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
          .map((s: string) => s.trim())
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
      return true;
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
      return true;
    }

    if (target.closest('[data-wg-proc-refresh]')) {
      void widgetsGetTopProcesses(systemWidgets.procSortBy)
        .then((list) => {
          systemWidgets.processes = list;
          patchWidgetsByKind('top_processes');
        })
        .catch(() => {});
      return true;
    }

    const killBtn = target.closest<HTMLButtonElement>('[data-wg-kill-pid]');
    if (killBtn && killBtn.dataset.wgKillPid) {
      const pid = Number(killBtn.dataset.wgKillPid);
      if (pid > 0) {
        if (systemWidgets.confirmKillPid !== pid) {
          systemWidgets.confirmKillPid = pid;
          if (ctx.confirmKillTimer !== null) window.clearTimeout(ctx.confirmKillTimer);
          ctx.confirmKillTimer = window.setTimeout(() => {
            ctx.confirmKillTimer = null;
            systemWidgets.confirmKillPid = null;
            patchWidgetsByKind('top_processes');
            patchWidgetsByKind('local_ports');
          }, 3000);
          patchWidgetsByKind('top_processes');
          patchWidgetsByKind('local_ports');
        } else {
          if (ctx.confirmKillTimer !== null) {
            window.clearTimeout(ctx.confirmKillTimer);
            ctx.confirmKillTimer = null;
          }
          systemWidgets.confirmKillPid = null;
          void widgetsKillProcess(pid)
            .then(async () => {
              ctx.controller.showNotification({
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
              ctx.controller.showNotification({
                title: tr('Не удалось завершить процесс', 'Failed to terminate process'),
                subtitle: String(err),
                durationMs: 2600,
              });
              patchWidgetsByKind('top_processes');
              patchWidgetsByKind('local_ports');
            });
        }
      }
      return true;
    }

    const powerModeBtn = target.closest<HTMLButtonElement>('[data-wg-power-mode]');
    if (powerModeBtn && powerModeBtn.dataset.wgPowerMode) {
      const mode = powerModeBtn.dataset.wgPowerMode;
      systemWidgets.powerSelectedMode =
        mode === 'shutdown' || mode === 'reboot' ? mode : 'sleep';
      patchWidgetsByKind('power_timer');
      return true;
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
          ctx.controller.showNotification({
            title: tr('Ошибка таймера ПК', 'Power timer error'),
            subtitle: String(err),
            durationMs: 2400,
          });
        });
      return true;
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
          ctx.controller.showNotification({
            title: tr('Ошибка таймера ПК', 'Power timer error'),
            subtitle: String(err),
            durationMs: 2400,
          });
        });
      return true;
    }

    if (target.closest('[data-wg-power-cancel]')) {
      void widgetsCancelPowerTimer()
        .then((st) => {
          systemWidgets.powerStatus = st;
          syncSystemWidgetsTicker();
          patchWidgetsByKind('power_timer');
        })
        .catch(() => {});
      return true;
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
      return true;
    }

    if (target.closest('[data-wg-empty-bin]')) {
      systemWidgets.cleanupBusy = 'bin';
      patchWidgetsByKind('cleanup_tool');
      void widgetsEmptyRecycleBin()
        .then((stats) => {
          systemWidgets.cleanupStats = stats;
          ctx.controller.showNotification({
            title: tr('Корзина очищена', 'Recycle Bin emptied'),
            subtitle: tr('Все удалённые файлы окончательно стёрты', 'All deleted files have been permanently removed'),
            durationMs: 2000,
          });
        })
        .catch((err) => {
          ctx.controller.showNotification({
            title: tr('Не удалось очистить корзину', 'Failed to empty Recycle Bin'),
            subtitle: String(err),
            durationMs: 2600,
          });
        })
        .finally(() => {
          systemWidgets.cleanupBusy = null;
          patchWidgetsByKind('cleanup_tool');
        });
      return true;
    }

    if (target.closest('[data-wg-clean-temp]')) {
      systemWidgets.cleanupBusy = 'temp';
      patchWidgetsByKind('cleanup_tool');
      void widgetsCleanTempFiles()
        .then(([res, stats]) => {
          systemWidgets.cleanupStats = stats;
          ctx.controller.showNotification({
            title: tr('Temp очищен', 'Temp files cleaned'),
            subtitle: `${tr('Освобождено', 'Freed')} ${formatBytesCompact(res.freed_bytes)}${res.skipped_count > 0 ? ` (${tr('занято', 'in use')}: ${res.skipped_count})` : ''}`,
            durationMs: 2400,
          });
        })
        .catch((err) => {
          ctx.controller.showNotification({
            title: tr('Ошибка очистки Temp', 'Temp cleanup error'),
            subtitle: String(err),
            durationMs: 2600,
          });
        })
        .finally(() => {
          systemWidgets.cleanupBusy = null;
          patchWidgetsByKind('cleanup_tool');
        });
      return true;
    }

    if (target.closest('[data-wg-audio-refresh]')) {
      void widgetsListAudioOutputs()
        .then((devs) => {
          systemWidgets.audioOutputs = devs;
          patchWidgetsByKind('audio_outputs');
        })
        .catch(() => {});
      return true;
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
            ctx.controller.showNotification({
              title: tr('Аудиовыход переключён', 'Audio output switched'),
              subtitle: active.name,
              durationMs: 1800,
            });
          }
          ctx.latestVolume = await getVolume().catch(() => ctx.latestVolume);
          updateVolumeDom(ctx.latestVolume);
          updateControlMasterVolumeDom(ctx.latestVolume);
          if (activeTabHasKind(['volume_mixer'])) {
            void loadControlSnapshot(false);
          }
        })
        .catch((err) => {
          ctx.controller.showNotification({
            title: tr('Не удалось переключить аудио', 'Failed to switch audio output'),
            subtitle: String(err),
            durationMs: 2500,
          });
        });
      return true;
    }

    if (target.closest('[data-wg-gpu-refresh]')) {
      void widgetsGetGpuStatus()
        .then((gpu) => {
          systemWidgets.gpuStatus = gpu;
          patchWidgetsByKind('gpu_status');
        })
        .catch(() => {});
      return true;
    }

    if (target.closest('[data-wg-ports-refresh]')) {
      void widgetsGetLocalPorts()
        .then((ports) => {
          systemWidgets.localPorts = ports;
          patchWidgetsByKind('local_ports');
        })
        .catch(() => {});
      return true;
    }

    // 3e. Виджеты этапа 4 (валюта/крипта, генератор, макросы, эмбиент, закладки, Steam)
    if (target.closest('[data-wg-fx-refresh]')) {
      void refreshCurrencyData(true);
      return true;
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
      return true;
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
      return true;
    }

    if (target.closest('[data-wg-gen-sym]')) {
      extraWidgets.genIncludeSymbols = !extraWidgets.genIncludeSymbols;
      extraWidgets.genValue = generateRandomSecret(
        extraWidgets.genMode,
        extraWidgets.genLength,
        extraWidgets.genIncludeSymbols,
      );
      patchWidgetsByKind('pass_uuid_gen');
      return true;
    }

    if (target.closest('[data-wg-gen-next]')) {
      extraWidgets.genValue = generateRandomSecret(
        extraWidgets.genMode,
        extraWidgets.genLength,
        extraWidgets.genIncludeSymbols,
      );
      patchWidgetsByKind('pass_uuid_gen');
      return true;
    }

    if (target.closest('[data-wg-gen-copy]')) {
      void copyTextToClipboard(extraWidgets.genValue)
        .then(() => {
          ctx.controller.showNotification({
            title: tr('Скопировано в буфер', 'Copied to clipboard'),
            subtitle:
              extraWidgets.genMode === 'uuid'
                ? tr('UUID v4 скопирован', 'UUID v4 copied')
                : tr('Секрет скопирован', 'Secret copied'),
            durationMs: 1400,
          });
        })
        .catch(() => {});
      return true;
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
            ctx.controller.showNotification({
              title: res.ok
                ? `${tr('Макрос', 'Macro')} «${macro.name}»`
                : `${tr('Ошибка', 'Error')} «${macro.name}»`,
              subtitle: res.output,
              durationMs: 2600,
            });
          })
          .catch((err) => {
            ctx.controller.showNotification({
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
      return true;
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
      return true;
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
      return true;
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
      return true;
    }

    if (target.closest('[data-wg-ambient-stop]')) {
      extraWidgets.ambientTracks.clear();
      ambientEngine.sync(extraWidgets.ambientTracks, extraWidgets.ambientVolume);
      patchWidgetsByKind('ambient_noise');
      return true;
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
      return true;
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
      return true;
    }

    if (target.closest('[data-wg-steam-refresh]')) {
      void widgetsGetSteamHub()
        .then((hub) => {
          extraWidgets.steamHub = hub;
          patchWidgetsByKind('steam_hub');
        })
        .catch(() => {});
      return true;
    }


  return false;
}
