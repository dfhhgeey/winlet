import { tr } from '../../core/i18n';
import type { NoteItem, NotesData, TimerEntry } from '../../core/types';
import { icons } from '../../ui/icons';
import { formatRecDuration } from '../stats';

export interface NotesUiState {
  activeFolderId: string; // 'all' или id папки
  activeNoteId: string | null;
  addingFolder: boolean;
  reminderMenuOpen: boolean;
  customMinutes: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Простая очистка HTML редактора от скриптов и лишних атрибутов
export function sanitizeNoteHtml(raw: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${raw}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const allowed = new Set([
    'B',
    'STRONG',
    'I',
    'EM',
    'S',
    'STRIKE',
    'CODE',
    'H3',
    'UL',
    'OL',
    'LI',
    'BR',
    'DIV',
    'P',
    'SPAN',
    'LABEL',
    'INPUT',
  ]);

  const walk = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        if (!allowed.has(el.tagName)) {
          const text = doc.createTextNode(el.textContent ?? '');
          node.replaceChild(text, el);
          continue;
        }
        // Оставляем только безопасные атрибуты (type/checked/class для чекбоксов)
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          if (el.tagName === 'INPUT' && (name === 'type' || name === 'checked')) {
            continue;
          }
          if (name === 'class' && attr.value.startsWith('note-')) {
            continue;
          }
          el.removeAttribute(attr.name);
        }
        if (el.tagName === 'INPUT') {
          el.setAttribute('type', 'checkbox');
        }
        walk(el);
      }
    }
  };

  walk(root);
  return root.innerHTML;
}

export function extractPlainPreview(html: string): string {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const text = (tmp.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text.length > 60 ? `${text.slice(0, 59)}…` : text;
}

export function getFilteredNotes(data: NotesData, folderId: string): NoteItem[] {
  const filtered =
    folderId === 'all'
      ? [...data.notes]
      : data.notes.filter((n) => n.folder_id === folderId);
  filtered.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updated_at - a.updated_at;
  });
  return filtered;
}

// Отрисовывает вкладку «Заметки»: папки, список, форматируемый редактор, таймеры и напоминания
export function renderNotesTab(
  data: NotesData,
  ui: NotesUiState,
  timers: TimerEntry[],
): string {
  const notesList = getFilteredNotes(data, ui.activeFolderId);
  const activeNote =
    data.notes.find((n) => n.id === ui.activeNoteId) ?? notesList[0] ?? null;

  const foldersHtml = `
    <button
      type="button"
      class="notes-folder-pill ${ui.activeFolderId === 'all' ? 'is-active' : ''}"
      data-note-folder="all"
    >
      ${tr('Все', 'All')} (${data.notes.length})
    </button>
    ${data.folders
      .map((f) => {
        const cnt = data.notes.filter((n) => n.folder_id === f.id).length;
        const canDel = f.id !== 'general';
        return `
          <button
            type="button"
            class="notes-folder-pill ${ui.activeFolderId === f.id ? 'is-active' : ''}"
            data-note-folder="${escapeHtml(f.id)}"
            title="${canDel ? tr('ПКМ — удалить папку', 'Right-click to delete folder') : escapeHtml(f.name)}"
          >
            <span>${escapeHtml(f.name)}</span>
            <span class="notes-folder-cnt">${cnt}</span>
          </button>
        `;
      })
      .join('')}
    <button type="button" id="btn-note-add-folder" class="notes-folder-add" title="${tr('Новая папка', 'New folder')}">
      ${icons.folderPlus(12)}
    </button>
  `;

  const folderInputHtml = ui.addingFolder
    ? `
      <div class="notes-new-folder-row">
        <input
          type="text"
          id="note-folder-input"
          class="notes-inline-input"
          placeholder="${tr('Название папки…', 'Folder name…')}"
          maxlength="24"
          autocomplete="off"
        />
        <button type="button" id="btn-note-folder-save" class="notes-mini-ok">${icons.check(12)}</button>
        <button type="button" id="btn-note-folder-cancel" class="notes-mini-cancel">${icons.close(12)}</button>
      </div>
    `
    : '';

  const listHtml =
    notesList.length === 0
      ? `<div class="notes-list-empty">${tr('В этой папке пока нет заметок', 'No notes in this folder yet')}</div>`
      : notesList
          .map((n) => {
            const isActive = activeNote?.id === n.id;
            return `
              <button
                type="button"
                class="notes-list-item ${isActive ? 'is-active' : ''}"
                data-note-select="${escapeHtml(n.id)}"
              >
                <div class="notes-item-top">
                  <span class="notes-item-title">${escapeHtml(n.title || tr('Без названия', 'Untitled'))}</span>
                  ${n.pinned ? `<span class="notes-item-pin">${icons.pin(10)}</span>` : ''}
                </div>
                <div class="notes-item-preview">${escapeHtml(n.plain_preview || tr('Пустая заметка', 'Empty note'))}</div>
              </button>
            `;
          })
          .join('');

  const activeTimersHtml =
    timers.length > 0
      ? `
        <div class="notes-active-timers">
          ${timers
            .slice(0, 2)
            .map(
              (t) => `
                <span class="notes-timer-chip ${t.is_reminder ? 'is-reminder' : ''}" title="${escapeHtml(t.label)}">
                  ${t.is_reminder ? icons.bell(11) : icons.timer(11)}
                  <span>${formatRecDuration(t.remaining_sec)}</span>
                  <button type="button" data-note-cancel-timer="${escapeHtml(t.id)}" title="${tr('Отменить', 'Cancel')}">${icons.close(10)}</button>
                </span>
              `,
            )
            .join('')}
        </div>
      `
      : '';

  const reminderPopoverHtml = ui.reminderMenuOpen
    ? `
      <div class="notes-reminder-popover" id="notes-reminder-popover">
        <div class="notes-rem-title">${tr('Напомнить о заметке', 'Remind about note')}</div>
        <div class="notes-rem-presets">
          <button type="button" class="notes-rem-btn" data-note-remind-min="10">${tr('Через 10 мин', 'In 10 min')}</button>
          <button type="button" class="notes-rem-btn" data-note-remind-min="30">${tr('Через 30 мин', 'In 30 min')}</button>
          <button type="button" class="notes-rem-btn" data-note-remind-min="60">${tr('Через 1 час', 'In 1 hour')}</button>
        </div>
        <div class="notes-rem-time-row">
          <input type="time" id="note-remind-time-input" class="notes-time-input" />
          <button type="button" id="btn-note-remind-at" class="notes-rem-btn is-accent">${tr('Задать', 'Set')}</button>
        </div>
      </div>
    `
    : '';

  const editorHtml = activeNote
    ? `
      <div class="notes-editor-head">
        <input
          type="text"
          id="note-title-input"
          class="notes-title-input"
          value="${escapeHtml(activeNote.title)}"
          placeholder="${tr('Заголовок заметки…', 'Note title…')}"
          autocomplete="off"
        />
        <button
          type="button"
          id="btn-note-pin"
          class="notes-head-btn ${activeNote.pinned ? 'is-pinned' : ''}"
          title="${activeNote.pinned ? tr('Открепить заметку', 'Unpin note') : tr('Закрепить заметку', 'Pin note')}"
        >${activeNote.pinned ? icons.pinOff(13) : icons.pin(13)}</button>
        <button
          type="button"
          id="btn-note-delete"
          class="notes-head-btn is-danger"
          title="${tr('Удалить заметку', 'Delete note')}"
        >${icons.trash(13)}</button>
      </div>

      <div class="notes-format-bar">
        <button type="button" class="notes-fmt-btn" data-note-fmt="bold" title="${tr('Жирный', 'Bold')}">${icons.bold(12)}</button>
        <button type="button" class="notes-fmt-btn" data-note-fmt="italic" title="${tr('Курсив', 'Italic')}">${icons.italic(12)}</button>
        <button type="button" class="notes-fmt-btn" data-note-fmt="strike" title="${tr('Зачёркнутый', 'Strikethrough')}">${icons.strikethrough(12)}</button>
        <button type="button" class="notes-fmt-btn" data-note-fmt="code" title="${tr('Код', 'Code')}">${icons.code(12)}</button>
        <button type="button" class="notes-fmt-btn" data-note-fmt="heading" title="${tr('Заголовок', 'Heading')}">H</button>
        <button type="button" class="notes-fmt-btn" data-note-fmt="list" title="${tr('Маркированный список', 'Bulleted list')}">${icons.list(12)}</button>
        <button type="button" class="notes-fmt-btn" data-note-fmt="checklist" title="${tr('Пункт чеклиста', 'Checklist item')}">${icons.checkSquare(12)}</button>
      </div>

      <div
        id="note-body-editor"
        class="notes-body-editor"
        contenteditable="true"
        spellcheck="false"
        data-placeholder="${tr('Напишите заметку, список задач или идею…', 'Write a note, to-do list, or idea…')}"
      >${activeNote.content_html}</div>

      <div class="notes-timer-bar">
        <div class="notes-timer-controls">
          <span class="notes-timer-label">${icons.timer(12)}</span>
          <button type="button" class="notes-tmr-btn" data-note-timer-min="5">${tr('5м', '5m')}</button>
          <button type="button" class="notes-tmr-btn" data-note-timer-min="15">${tr('15м', '15m')}</button>
          <button type="button" class="notes-tmr-btn" data-note-timer-min="25" title="${tr('Помодоро 25 минут', 'Pomodoro 25 minutes')}">${tr('25м', '25m')}</button>
          <input
            type="number"
            id="note-timer-mins"
            class="notes-mins-input"
            min="1"
            max="360"
            value="${escapeHtml(ui.customMinutes)}"
            placeholder="${tr('мин', 'min')}"
            title="${tr('Своё время в минутах', 'Custom duration in minutes')}"
          />
          <button type="button" id="btn-note-timer-custom" class="notes-tmr-btn is-accent" title="${tr('Запустить таймер с кольцом в пилюле', 'Start timer with pill ring')}">
            ${icons.play(11)}
          </button>

          <div class="notes-rem-wrap">
            <button
              type="button"
              id="btn-note-remind-toggle"
              class="notes-tmr-btn ${ui.reminderMenuOpen ? 'is-accent' : ''}"
              title="${tr('Напомнить об этой заметке', 'Remind about this note')}"
            >
              ${icons.bell(12)}
              <span>${tr('Напомнить', 'Remind')}</span>
            </button>
            ${reminderPopoverHtml}
          </div>
        </div>
        ${activeTimersHtml}
      </div>
    `
    : `
      <div class="notes-editor-empty">
        <div class="notes-empty-icon">${icons.notes(22)}</div>
        <div class="notes-empty-text">${tr('Выберите заметку или создайте новую', 'Select a note or create a new one')}</div>
        <button type="button" id="btn-note-create-empty" class="notes-tmr-btn is-accent">
          ${icons.plus(13)}
          <span>${tr('Новая заметка', 'New note')}</span>
        </button>
      </div>
    `;

  return `
    <div class="tab-panel tab-notes" data-tab="notes">
      <div class="notes-folders-bar">
        ${foldersHtml}
      </div>
      ${folderInputHtml}
      <div class="notes-split">
        <aside class="notes-sidebar">
          <button type="button" id="btn-note-new" class="notes-new-btn">
            ${icons.plus(13)}
            <span>${tr('Новая заметка', 'New note')}</span>
          </button>
          <div class="notes-list">
            ${listHtml}
          </div>
        </aside>

        <section class="notes-editor-pane">
          ${editorHtml}
        </section>
      </div>
    </div>
  `;
}
