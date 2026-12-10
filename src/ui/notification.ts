import type { NotificationPayload } from '../core/types';
import { icons } from './icons';

// Отрисовывает компактное уведомление или интерактивный запрос с несколькими кнопками (ИИ-агенты)
export function renderNotificationContent(
  payload: NotificationPayload,
  onActionClick: () => void,
  onDismiss: () => void,
): HTMLElement {
  const hasMultiButtons = Boolean(payload.buttons && payload.buttons.length > 0);
  const isStacked = Boolean(payload.buttons && payload.buttons.length > 2);

  const root = document.createElement('div');
  root.className = `notif-view ${hasMultiButtons ? 'has-multi-actions' : ''} ${isStacked ? 'is-stacked' : ''}`;
  root.addEventListener('mousedown', (e) => e.stopPropagation());
  root.addEventListener('click', (e) => e.stopPropagation());

  const mainRow = document.createElement('div');
  mainRow.className = 'notif-main-row';

  const iconWrap = document.createElement('div');
  iconWrap.className = `notif-icon ${hasMultiButtons ? 'is-agent' : ''}`;
  iconWrap.innerHTML = hasMultiButtons ? icons.bot(14) : icons.check(14);

  const textWrap = document.createElement('div');
  textWrap.className = 'notif-text';

  const titleEl = document.createElement('div');
  titleEl.className = 'notif-title';
  titleEl.textContent = payload.title;
  textWrap.appendChild(titleEl);

  if (payload.subtitle) {
    const subEl = document.createElement('div');
    subEl.className = 'notif-subtitle';
    subEl.textContent = payload.subtitle;
    textWrap.appendChild(subEl);
  }

  mainRow.appendChild(iconWrap);
  mainRow.appendChild(textWrap);

  if (hasMultiButtons && payload.buttons) {
    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'notif-buttons-row';

    for (const item of payload.buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const variantCls = item.variant ? `is-${item.variant}` : '';
      btn.className = `notif-action-btn ${variantCls}`;
      btn.textContent = item.label;
      btn.addEventListener('mousedown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        item.onClick();
        onDismiss();
      });
      actionsWrap.appendChild(btn);
    }

    if (isStacked) {
      root.appendChild(mainRow);
      root.appendChild(actionsWrap);
    } else {
      mainRow.appendChild(actionsWrap);
      root.appendChild(mainRow);
    }
  } else {
    if (payload.actionLabel) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'notif-action-btn';
      btn.textContent = payload.actionLabel;
      btn.addEventListener('mousedown', (e) => {
        e.stopPropagation();
      });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onActionClick();
        onDismiss();
      });
      mainRow.appendChild(btn);
    }
    root.appendChild(mainRow);
  }

  return root;
}
