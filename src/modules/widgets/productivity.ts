import { tr } from '../../core/i18n';
import type { TabWidgetInstance } from '../../core/types';
import { icons } from '../../ui/icons';
import { formatRecDuration } from '../stats';

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

export interface HabitItem {
  id: string;
  name: string;
  streak: number;
  last_done: string;
}

export interface TallyItem {
  id: string;
  name: string;
  value: number;
}

export interface EyeBreakRuntimeState {
  workMin: number;
  phase: 'work' | 'rest';
  running: boolean;
  remainingSec: number;
}

export interface RandomPickerRuntimeState {
  result: string;
  kindLabel: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getLocalTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLocalYesterdayIso(): string {
  const d = new Date(Date.now() - 86_400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getDefaultTodos(): TodoItem[] {
  return [];
}

export function getTodosFromWidget(widget: TabWidgetInstance): TodoItem[] {
  const raw = widget.settings?.items;
  if (!Array.isArray(raw)) return getDefaultTodos();
  return raw.filter(
    (x): x is TodoItem =>
      Boolean(x) &&
      typeof x === 'object' &&
      typeof (x as TodoItem).id === 'string' &&
      typeof (x as TodoItem).text === 'string',
  );
}

export function getDefaultHabits(): HabitItem[] {
  return [
    { id: 'hab-water', name: tr('Вода 2л', 'Water 2L'), streak: 0, last_done: '' },
    { id: 'hab-sport', name: tr('Зарядка', 'Workout'), streak: 0, last_done: '' },
    { id: 'hab-read', name: tr('Чтение', 'Reading'), streak: 0, last_done: '' },
  ];
}

export function getHabitsFromWidget(widget: TabWidgetInstance): HabitItem[] {
  const raw = widget.settings?.habits;
  if (!Array.isArray(raw)) return getDefaultHabits();
  return raw.filter(
    (x): x is HabitItem =>
      Boolean(x) &&
      typeof x === 'object' &&
      typeof (x as HabitItem).id === 'string' &&
      typeof (x as HabitItem).name === 'string',
  );
}

export function getDefaultTallies(): TallyItem[] {
  return [
    { id: 'tal-1', name: tr('Подходы', 'Sets'), value: 0 },
    { id: 'tal-2', name: tr('Стаканы', 'Cups'), value: 0 },
  ];
}

export function getTalliesFromWidget(widget: TabWidgetInstance): TallyItem[] {
  const raw = widget.settings?.counters;
  if (!Array.isArray(raw)) return getDefaultTallies();
  return raw.filter(
    (x): x is TallyItem =>
      Boolean(x) &&
      typeof x === 'object' &&
      typeof (x as TallyItem).id === 'string' &&
      typeof (x as TallyItem).name === 'string',
  );
}

export function getDefaultCountdownTarget(): { label: string; date: string } {
  const now = new Date();
  const nextYear = now.getFullYear() + 1;
  return {
    label: tr(`Новый ${nextYear} год`, `New Year ${nextYear}`),
    date: `${nextYear}-01-01`,
  };
}

// 16. Мини-список дел (To-Do)
export function renderTodoWidget(widget: TabWidgetInstance): string {
  const heading = (widget.title || '').trim() || tr('Список дел', 'To-Do List');
  const items = getTodosFromWidget(widget);
  const doneCount = items.filter((i) => i.done).length;
  const sorted = [...items].sort((a, b) => Number(a.done) - Number(b.done));

  const listHtml =
    sorted.length > 0
      ? sorted
          .map(
            (item) => `
          <div class="wg-todo-row ${item.done ? 'is-done' : ''}">
            <button
              type="button"
              class="wg-todo-check ${item.done ? 'is-done' : ''}"
              data-wg-todo-toggle="${escapeHtml(widget.id)}:${escapeHtml(item.id)}"
              title="${tr('Отметить', 'Toggle')}"
            >${item.done ? icons.check(10) : ''}</button>
            <span class="wg-todo-text" title="${escapeHtml(item.text)}">${escapeHtml(item.text)}</span>
            <button
              type="button"
              class="wg-mini-del"
              data-wg-todo-del="${escapeHtml(widget.id)}:${escapeHtml(item.id)}"
              title="${tr('Удалить', 'Delete')}"
            >×</button>
          </div>
        `,
          )
          .join('')
      : `<div class="wg-muted">${tr('Задач пока нет — добавьте ниже', 'No tasks yet — add one below')}</div>`;

  return `
    <div class="wg-card wg-todo">
      <div class="wg-head">
        <span class="wg-head-title">${icons.checkSquare(13)} ${escapeHtml(heading)}</span>
        <div class="wg-head-actions">
          <span class="wg-head-val">${doneCount}/${items.length}</span>
          ${
            doneCount > 0
              ? `<button type="button" class="wg-link-btn" data-wg-todo-clear="${escapeHtml(widget.id)}" title="${tr('Удалить выполненные', 'Clear completed')}">${tr('Очистить', 'Clear')}</button>`
              : ''
          }
        </div>
      </div>
      <div class="wg-todo-list">${listHtml}</div>
      <div class="wg-inline-add">
        <input
          type="text"
          class="wg-input widget-focus-input"
          data-wg-todo-input="${escapeHtml(widget.id)}"
          placeholder="${tr('Новая задача...', 'New task...')}"
        />
        <button type="button" class="wg-btn-sm" data-wg-todo-add="${escapeHtml(widget.id)}" title="${tr('Добавить', 'Add')}">+</button>
      </div>
    </div>
  `;
}

// 17. Трекер привычек
export function renderHabitTrackerWidget(widget: TabWidgetInstance): string {
  const heading = (widget.title || '').trim() || tr('Привычки дня', 'Daily Habits');
  const habits = getHabitsFromWidget(widget);
  const today = getLocalTodayIso();
  const yesterday = getLocalYesterdayIso();
  const doneTodayCount = habits.filter((h) => h.last_done === today).length;

  const chipsHtml =
    habits.length > 0
      ? habits
          .map((h) => {
            const isDone = h.last_done === today;
            const visibleStreak =
              h.last_done === today || h.last_done === yesterday ? h.streak : 0;
            return `
              <div class="wg-habit-chip ${isDone ? 'is-done' : ''}">
                <button
                  type="button"
                  class="wg-habit-btn"
                  data-wg-habit-toggle="${escapeHtml(widget.id)}:${escapeHtml(h.id)}"
                  title="${escapeHtml(h.name)} · ${tr('серия', 'streak')}: ${visibleStreak}"
                >
                  <span class="wg-habit-dot">${isDone ? icons.check(10) : ''}</span>
                  <span class="wg-habit-name">${escapeHtml(h.name)}</span>
                  ${visibleStreak > 0 ? `<span class="wg-habit-streak">${visibleStreak}${tr('д', 'd')}</span>` : ''}
                </button>
                <button
                  type="button"
                  class="wg-mini-del"
                  data-wg-habit-del="${escapeHtml(widget.id)}:${escapeHtml(h.id)}"
                  title="${tr('Удалить привычку', 'Remove habit')}"
                >×</button>
              </div>
            `;
          })
          .join('')
      : `<div class="wg-muted">${tr('Добавьте привычку ниже', 'Add a habit below')}</div>`;

  return `
    <div class="wg-card wg-habits">
      <div class="wg-head">
        <span class="wg-head-title">${icons.sparkles(13)} ${escapeHtml(heading)}</span>
        <span class="wg-head-val">${doneTodayCount}/${habits.length}</span>
      </div>
      <div class="wg-habits-list">${chipsHtml}</div>
      <div class="wg-inline-add">
        <input
          type="text"
          class="wg-input widget-focus-input"
          data-wg-habit-input="${escapeHtml(widget.id)}"
          placeholder="${tr('Привычка...', 'Habit...')}"
        />
        <button type="button" class="wg-btn-sm" data-wg-habit-add="${escapeHtml(widget.id)}" title="${tr('Добавить', 'Add')}">+</button>
      </div>
    </div>
  `;
}

// 18. Обратный отсчёт до даты
export function renderDateCountdownWidget(
  widget: TabWidgetInstance,
  editing: boolean,
): string {
  const def = getDefaultCountdownTarget();
  const label =
    (typeof widget.settings?.label === 'string' && widget.settings.label.trim()) ||
    (widget.title || '').trim() ||
    def.label;
  const targetDateStr =
    (typeof widget.settings?.target_date === 'string' && widget.settings.target_date.trim()) ||
    def.date;

  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const parts = targetDateStr.split('-').map((n) => Number(n));
  const targetMidnight =
    parts.length === 3 && parts.every((n) => !Number.isNaN(n))
      ? new Date(parts[0], parts[1] - 1, parts[2]).getTime()
      : todayMidnight;
  const diffDays = Math.round((targetMidnight - todayMidnight) / 86_400_000);

  let bigValue = tr('Сегодня!', 'Today!');
  let subLabel = tr('Наступил этот день', 'Target date reached');
  if (diffDays > 0) {
    bigValue = `${diffDays} ${tr('дн.', 'd')}`;
    const hoursLeft = Math.max(
      0,
      Math.floor((targetMidnight - Date.now()) / 3_600_000) % 24,
    );
    subLabel =
      diffDays <= 7 && hoursLeft > 0
        ? `${tr('ещё', 'in')} ${hoursLeft} ${tr('ч', 'h')} · ${targetDateStr}`
        : targetDateStr;
  } else if (diffDays < 0) {
    bigValue = `+${Math.abs(diffDays)} ${tr('дн.', 'd')}`;
    subLabel = `${tr('прошло с', 'since')} ${targetDateStr}`;
  }

  if (editing) {
    return `
      <div class="wg-card wg-countdown is-editing">
        <div class="wg-head">
          <span class="wg-head-title">${icons.clock(13)} ${tr('До даты', 'Countdown')}</span>
          <button type="button" class="wg-link-btn" data-wg-cd-cancel="${escapeHtml(widget.id)}">${tr('Отмена', 'Cancel')}</button>
        </div>
        <div class="wg-cd-form">
          <input
            type="text"
            class="wg-input widget-focus-input"
            data-wg-cd-label-input="${escapeHtml(widget.id)}"
            value="${escapeHtml(label)}"
            placeholder="${tr('Название события', 'Event name')}"
          />
          <div class="wg-inline-add">
            <input
              type="date"
              class="wg-input widget-focus-input"
              data-wg-cd-date-input="${escapeHtml(widget.id)}"
              value="${escapeHtml(targetDateStr)}"
            />
            <button type="button" class="wg-btn-sm" data-wg-cd-save="${escapeHtml(widget.id)}">${tr('Ок', 'OK')}</button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="wg-card wg-countdown">
      <div class="wg-head">
        <span class="wg-head-title">${icons.clock(13)} ${escapeHtml(label)}</span>
        <button type="button" class="wg-icon-btn" data-wg-cd-edit="${escapeHtml(widget.id)}" title="${tr('Изменить дату', 'Edit date')}">${icons.pencil(11)}</button>
      </div>
      <div class="wg-cd-body">
        <div class="wg-cd-days">${escapeHtml(bigValue)}</div>
        <div class="wg-cd-date">${escapeHtml(subLabel)}</div>
      </div>
    </div>
  `;
}

// 19. Таймер перерыва для глаз (20-20-20)
export function renderEyeBreakWidget(
  widget: TabWidgetInstance,
  state: EyeBreakRuntimeState,
): string {
  const heading = (widget.title || '').trim() || tr('Отдых глаз 20-20-20', 'Eye Break 20-20-20');
  const isRest = state.phase === 'rest';
  const presets = [15, 20, 30];

  return `
    <div class="wg-card wg-eyebreak ${isRest ? 'is-rest' : ''}">
      <div class="wg-head">
        <span class="wg-head-title">${icons.timer(13)} ${escapeHtml(heading)}</span>
        <span class="wg-eye-phase" data-wg-eye-phase="${escapeHtml(widget.id)}">${isRest ? tr('Смотри вдаль 20с', 'Look 20 ft away 20s') : `${state.workMin} ${tr('мин', 'min')}`}</span>
      </div>
      <div class="wg-eye-main">
        <span class="wg-eye-clock" data-wg-eye-clock="${escapeHtml(widget.id)}">${formatRecDuration(state.remainingSec)}</span>
        <div class="wg-eye-actions">
          <button
            type="button"
            class="wg-chip-btn ${state.running ? 'is-active' : ''}"
            data-wg-eye-toggle="${escapeHtml(widget.id)}"
          >${state.running ? tr('Пауза', 'Pause') : tr('Старт', 'Start')}</button>
          <button
            type="button"
            class="wg-icon-btn"
            data-wg-eye-reset="${escapeHtml(widget.id)}"
            title="${tr('Сброс', 'Reset')}"
          >${icons.refresh(11)}</button>
        </div>
      </div>
      <div class="wg-eye-presets">
        ${presets
          .map(
            (m) => `
          <button
            type="button"
            class="wg-mini-pill ${state.workMin === m ? 'is-active' : ''}"
            data-wg-eye-mins="${escapeHtml(widget.id)}:${m}"
          >${m}${tr('м', 'm')}</button>
        `,
          )
          .join('')}
      </div>
    </div>
  `;
}

// 20. Произвольные счётчики Tally
export function renderTallyCounterWidget(widget: TabWidgetInstance): string {
  const heading = (widget.title || '').trim() || tr('Счётчики', 'Tally Counters');
  const counters = getTalliesFromWidget(widget);

  const rowsHtml = counters
    .map(
      (c) => `
      <div class="wg-tally-row">
        <span class="wg-tally-name" title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</span>
        <div class="wg-tally-controls">
          <button type="button" class="wg-tally-btn" data-wg-tally-step="${escapeHtml(widget.id)}:${escapeHtml(c.id)}:-1">−</button>
          <span class="wg-tally-val">${c.value}</span>
          <button type="button" class="wg-tally-btn" data-wg-tally-step="${escapeHtml(widget.id)}:${escapeHtml(c.id)}:1">+</button>
          <button type="button" class="wg-mini-del" data-wg-tally-reset="${escapeHtml(widget.id)}:${escapeHtml(c.id)}" title="${tr('Сброс', 'Reset')}">↺</button>
          ${
            counters.length > 1
              ? `<button type="button" class="wg-mini-del" data-wg-tally-del="${escapeHtml(widget.id)}:${escapeHtml(c.id)}" title="${tr('Удалить', 'Delete')}">×</button>`
              : ''
          }
        </div>
      </div>
    `,
    )
    .join('');

  return `
    <div class="wg-card wg-tally">
      <div class="wg-head">
        <span class="wg-head-title">${icons.plus(13)} ${escapeHtml(heading)}</span>
      </div>
      <div class="wg-tally-list">${rowsHtml}</div>
      <div class="wg-inline-add">
        <input
          type="text"
          class="wg-input widget-focus-input"
          data-wg-tally-input="${escapeHtml(widget.id)}"
          placeholder="${tr('Новый счётчик...', 'New counter...')}"
        />
        <button type="button" class="wg-btn-sm" data-wg-tally-add="${escapeHtml(widget.id)}" title="${tr('Добавить', 'Add')}">+</button>
      </div>
    </div>
  `;
}

// 21. Рулетка / Случайный выбор
export function renderRandomPickerWidget(
  widget: TabWidgetInstance,
  runtime?: RandomPickerRuntimeState,
): string {
  const heading = (widget.title || '').trim() || tr('Случайный выбор', 'Random Picker');
  const optionsText =
    typeof widget.settings?.options === 'string' && widget.settings.options.trim()
      ? widget.settings.options
      : tr('Пицца, Суши, Бургер, Салат', 'Pizza, Sushi, Burger, Salad');

  const resultHtml = runtime
    ? `<div class="wg-rand-res"><span class="wg-rand-kind">${escapeHtml(runtime.kindLabel)}:</span> <strong>${escapeHtml(runtime.result)}</strong></div>`
    : `<div class="wg-rand-res is-idle">${tr('Нажмите кнопку или «Список»', 'Click a button or “Pick”')}</div>`;

  return `
    <div class="wg-card wg-random">
      <div class="wg-head">
        <span class="wg-head-title">${icons.sparkles(13)} ${escapeHtml(heading)}</span>
      </div>
      <div class="wg-rand-btns">
        <button type="button" class="wg-chip-btn" data-wg-rand-coin="${escapeHtml(widget.id)}">${tr('Монетка', 'Coin')}</button>
        <button type="button" class="wg-chip-btn" data-wg-rand-dice="${escapeHtml(widget.id)}:6">d6</button>
        <button type="button" class="wg-chip-btn" data-wg-rand-dice="${escapeHtml(widget.id)}:20">d20</button>
        <button type="button" class="wg-chip-btn is-accent" data-wg-rand-list="${escapeHtml(widget.id)}">${tr('Список', 'Pick')}</button>
      </div>
      <div data-wg-rand-slot="${escapeHtml(widget.id)}">${resultHtml}</div>
      <input
        type="text"
        class="wg-input widget-focus-input wg-rand-options"
        data-wg-rand-options="${escapeHtml(widget.id)}"
        value="${escapeHtml(optionsText)}"
        placeholder="${tr('Варианты через запятую...', 'Comma-separated options...')}"
      />
    </div>
  `;
}
