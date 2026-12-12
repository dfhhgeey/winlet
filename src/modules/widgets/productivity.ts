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
    { id: 'hab-water', name: 'Вода 2л', streak: 0, last_done: '' },
    { id: 'hab-sport', name: 'Зарядка', streak: 0, last_done: '' },
    { id: 'hab-read', name: 'Чтение', streak: 0, last_done: '' },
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
    { id: 'tal-1', name: 'Подходы', value: 0 },
    { id: 'tal-2', name: 'Стаканы', value: 0 },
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
    label: `Новый ${nextYear} год`,
    date: `${nextYear}-01-01`,
  };
}

// 16. Мини-список дел (To-Do)
export function renderTodoWidget(widget: TabWidgetInstance): string {
  const heading = (widget.title || '').trim() || 'Список дел';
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
              title="Отметить"
            >${item.done ? icons.check(10) : ''}</button>
            <span class="wg-todo-text" title="${escapeHtml(item.text)}">${escapeHtml(item.text)}</span>
            <button
              type="button"
              class="wg-mini-del"
              data-wg-todo-del="${escapeHtml(widget.id)}:${escapeHtml(item.id)}"
              title="Удалить"
            >×</button>
          </div>
        `,
          )
          .join('')
      : '<div class="wg-muted">Задач пока нет — добавьте ниже</div>';

  return `
    <div class="wg-card wg-todo">
      <div class="wg-head">
        <span class="wg-head-title">${icons.checkSquare(13)} ${escapeHtml(heading)}</span>
        <div class="wg-head-actions">
          <span class="wg-head-val">${doneCount}/${items.length}</span>
          ${
            doneCount > 0
              ? `<button type="button" class="wg-link-btn" data-wg-todo-clear="${escapeHtml(widget.id)}" title="Удалить выполненные">Очистить</button>`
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
          placeholder="Новая задача..."
        />
        <button type="button" class="wg-btn-sm" data-wg-todo-add="${escapeHtml(widget.id)}" title="Добавить">+</button>
      </div>
    </div>
  `;
}

// 17. Трекер привычек
export function renderHabitTrackerWidget(widget: TabWidgetInstance): string {
  const heading = (widget.title || '').trim() || 'Привычки дня';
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
                  title="${escapeHtml(h.name)} · серия: ${visibleStreak}"
                >
                  <span class="wg-habit-dot">${isDone ? icons.check(10) : ''}</span>
                  <span class="wg-habit-name">${escapeHtml(h.name)}</span>
                  ${visibleStreak > 0 ? `<span class="wg-habit-streak">${visibleStreak}д</span>` : ''}
                </button>
                <button
                  type="button"
                  class="wg-mini-del"
                  data-wg-habit-del="${escapeHtml(widget.id)}:${escapeHtml(h.id)}"
                  title="Удалить привычку"
                >×</button>
              </div>
            `;
          })
          .join('')
      : '<div class="wg-muted">Добавьте привычку ниже</div>';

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
          placeholder="Привычка..."
        />
        <button type="button" class="wg-btn-sm" data-wg-habit-add="${escapeHtml(widget.id)}" title="Добавить">+</button>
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

  let bigValue = 'Сегодня!';
  let subLabel = 'Наступил этот день';
  if (diffDays > 0) {
    bigValue = `${diffDays} дн.`;
    const hoursLeft = Math.max(
      0,
      Math.floor((targetMidnight - Date.now()) / 3_600_000) % 24,
    );
    subLabel = diffDays <= 7 && hoursLeft > 0 ? `ещё ${hoursLeft} ч · ${targetDateStr}` : targetDateStr;
  } else if (diffDays < 0) {
    bigValue = `+${Math.abs(diffDays)} дн.`;
    subLabel = `прошло с ${targetDateStr}`;
  }

  if (editing) {
    return `
      <div class="wg-card wg-countdown is-editing">
        <div class="wg-head">
          <span class="wg-head-title">${icons.clock(13)} До даты</span>
          <button type="button" class="wg-link-btn" data-wg-cd-cancel="${escapeHtml(widget.id)}">Отмена</button>
        </div>
        <div class="wg-cd-form">
          <input
            type="text"
            class="wg-input widget-focus-input"
            data-wg-cd-label-input="${escapeHtml(widget.id)}"
            value="${escapeHtml(label)}"
            placeholder="Название события"
          />
          <div class="wg-inline-add">
            <input
              type="date"
              class="wg-input widget-focus-input"
              data-wg-cd-date-input="${escapeHtml(widget.id)}"
              value="${escapeHtml(targetDateStr)}"
            />
            <button type="button" class="wg-btn-sm" data-wg-cd-save="${escapeHtml(widget.id)}">Ок</button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="wg-card wg-countdown">
      <div class="wg-head">
        <span class="wg-head-title">${icons.clock(13)} ${escapeHtml(label)}</span>
        <button type="button" class="wg-icon-btn" data-wg-cd-edit="${escapeHtml(widget.id)}" title="Изменить дату">${icons.pencil(11)}</button>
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
  const heading = (widget.title || '').trim() || 'Отдых глаз 20-20-20';
  const isRest = state.phase === 'rest';
  const presets = [15, 20, 30];

  return `
    <div class="wg-card wg-eyebreak ${isRest ? 'is-rest' : ''}">
      <div class="wg-head">
        <span class="wg-head-title">${icons.timer(13)} ${escapeHtml(heading)}</span>
        <span class="wg-eye-phase" data-wg-eye-phase="${escapeHtml(widget.id)}">${isRest ? 'Смотри вдаль 20с' : `${state.workMin} мин`}</span>
      </div>
      <div class="wg-eye-main">
        <span class="wg-eye-clock" data-wg-eye-clock="${escapeHtml(widget.id)}">${formatRecDuration(state.remainingSec)}</span>
        <div class="wg-eye-actions">
          <button
            type="button"
            class="wg-chip-btn ${state.running ? 'is-active' : ''}"
            data-wg-eye-toggle="${escapeHtml(widget.id)}"
          >${state.running ? 'Пауза' : 'Старт'}</button>
          <button
            type="button"
            class="wg-icon-btn"
            data-wg-eye-reset="${escapeHtml(widget.id)}"
            title="Сброс"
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
          >${m}м</button>
        `,
          )
          .join('')}
      </div>
    </div>
  `;
}

// 20. Произвольные счётчики Tally
export function renderTallyCounterWidget(widget: TabWidgetInstance): string {
  const heading = (widget.title || '').trim() || 'Счётчики';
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
          <button type="button" class="wg-mini-del" data-wg-tally-reset="${escapeHtml(widget.id)}:${escapeHtml(c.id)}" title="Сброс">↺</button>
          ${
            counters.length > 1
              ? `<button type="button" class="wg-mini-del" data-wg-tally-del="${escapeHtml(widget.id)}:${escapeHtml(c.id)}" title="Удалить">×</button>`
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
          placeholder="Новый счётчик..."
        />
        <button type="button" class="wg-btn-sm" data-wg-tally-add="${escapeHtml(widget.id)}" title="Добавить">+</button>
      </div>
    </div>
  `;
}

// 21. Рулетка / Случайный выбор
export function renderRandomPickerWidget(
  widget: TabWidgetInstance,
  runtime?: RandomPickerRuntimeState,
): string {
  const heading = (widget.title || '').trim() || 'Случайный выбор';
  const optionsText =
    typeof widget.settings?.options === 'string' && widget.settings.options.trim()
      ? widget.settings.options
      : 'Пицца, Суши, Бургер, Салат';

  const resultHtml = runtime
    ? `<div class="wg-rand-res"><span class="wg-rand-kind">${escapeHtml(runtime.kindLabel)}:</span> <strong>${escapeHtml(runtime.result)}</strong></div>`
    : '<div class="wg-rand-res is-idle">Нажмите кнопку или «Список»</div>';

  return `
    <div class="wg-card wg-random">
      <div class="wg-head">
        <span class="wg-head-title">${icons.sparkles(13)} ${escapeHtml(heading)}</span>
      </div>
      <div class="wg-rand-btns">
        <button type="button" class="wg-chip-btn" data-wg-rand-coin="${escapeHtml(widget.id)}">Монетка</button>
        <button type="button" class="wg-chip-btn" data-wg-rand-dice="${escapeHtml(widget.id)}:6">d6</button>
        <button type="button" class="wg-chip-btn" data-wg-rand-dice="${escapeHtml(widget.id)}:20">d20</button>
        <button type="button" class="wg-chip-btn is-accent" data-wg-rand-list="${escapeHtml(widget.id)}">Список</button>
      </div>
      <div data-wg-rand-slot="${escapeHtml(widget.id)}">${resultHtml}</div>
      <input
        type="text"
        class="wg-input widget-focus-input wg-rand-options"
        data-wg-rand-options="${escapeHtml(widget.id)}"
        value="${escapeHtml(optionsText)}"
        placeholder="Варианты через запятую..."
      />
    </div>
  `;
}
