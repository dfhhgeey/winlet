import type { AgentsSnapshotPayload, AgentStatusItem } from '../../core/types';
import { icons } from '../../ui/icons';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stateBadgeText(state: string): string {
  switch (state) {
    case 'thinking':
      return 'Думает';
    case 'working':
      return 'Работает';
    case 'waiting':
      return 'Ждёт ответа';
    case 'done':
      return 'Готово';
    case 'error':
      return 'Ошибка';
    default:
      return 'Ожидание';
  }
}

function renderAgentCard(
  title: string,
  status: AgentStatusItem | undefined,
  actionsHtml: string,
): string {
  const st = status?.state ?? 'idle';
  const detail = status?.detail ?? 'Подключён к локальному хуку';
  const badge = stateBadgeText(st);

  return `
    <div class="agent-card is-state-${escapeHtml(st)}">
      <div class="agent-card-head">
        <div class="agent-card-name">
          <span class="agent-dot is-${escapeHtml(st)}"></span>
          <span>${title}</span>
        </div>
        <span class="agent-state-pill is-${escapeHtml(st)}">${badge}</span>
      </div>
      <div class="agent-card-detail" title="${escapeHtml(detail)}">${escapeHtml(detail)}</div>
      <div class="agent-card-actions">
        ${actionsHtml}
      </div>
    </div>
  `;
}

export function renderAgentsTab(snap: AgentsSnapshotPayload): string {
  const agStatus = snap.active_agents.find((a) => a.agent === 'antigravity');
  const ocStatus = snap.active_agents.find((a) => a.agent === 'opencode');

  const agCard = renderAgentCard(
    'Antigravity',
    agStatus,
    `
      <button type="button" class="agent-mini-btn is-primary" id="btn-agent-copy-ag-hook" title="Скопировать PowerShell-команду хука (UTF-8) для Antigravity">
        ${icons.copy(11)} Скопировать команду хука
      </button>
    `,
  );

  const ocCard = renderAgentCard(
    'OpenCode',
    ocStatus,
    snap.opencode_plugin_installed
      ? `<button type="button" class="agent-mini-btn is-installed" id="btn-agent-oc-uninstall" title="Удалить плагин ${escapeHtml(snap.opencode_plugin_path)}">${icons.check(11)} Плагин установлен (удалить)</button>`
      : `<button type="button" class="agent-mini-btn is-primary" id="btn-agent-oc-install" title="Установить плагин в ${escapeHtml(snap.opencode_plugin_path)}">Установить плагин OpenCode</button>`,
  );

  const pendingHtml =
    snap.pending_decisions.length > 0
      ? snap.pending_decisions
          .map((d) => {
            const buttonsHtml =
              d.kind === 'choice' && d.options.length > 0
                ? d.options
                    .map(
                      (opt) => `
                        <button
                          type="button"
                          class="agent-dec-btn is-choice"
                          data-agent-decide="${escapeHtml(d.id)}"
                          data-agent-action="select"
                          data-agent-selected="${escapeHtml(opt)}"
                        >${escapeHtml(opt)}</button>
                      `,
                    )
                    .join('') +
                  `<button type="button" class="agent-dec-btn is-deny" data-agent-decide="${escapeHtml(d.id)}" data-agent-action="cancel">Отмена</button>`
                : `
                    <button type="button" class="agent-dec-btn is-allow" data-agent-decide="${escapeHtml(d.id)}" data-agent-action="allow">Разрешить</button>
                    <button type="button" class="agent-dec-btn is-deny" data-agent-decide="${escapeHtml(d.id)}" data-agent-action="deny">Запретить</button>
                  `;

            return `
              <div class="agent-decision-card">
                <div class="agent-decision-top">
                  <span class="agent-origin-tag is-${escapeHtml(d.agent)}">${escapeHtml(d.label)}</span>
                  <span class="agent-decision-title">${escapeHtml(d.title)}</span>
                </div>
                ${d.detail ? `<div class="agent-decision-detail">${escapeHtml(d.detail)}</div>` : ''}
                <div class="agent-decision-btns">${buttonsHtml}</div>
              </div>
            `;
          })
          .join('')
      : `<div class="agent-empty-box">Нет активных запросов подтверждения от Antigravity или OpenCode</div>`;

  const historyHtml =
    snap.history.length > 0
      ? snap.history
          .map(
            (h) => `
              <div class="agent-hist-row">
                <span class="agent-origin-tag is-${escapeHtml(h.agent)}">${escapeHtml(h.label)}</span>
                <span class="agent-hist-summary" title="${escapeHtml(h.summary)}">${escapeHtml(h.summary)}</span>
                <span class="agent-hist-outcome">${escapeHtml(h.outcome)}</span>
              </div>
            `,
          )
          .join('')
      : `<div class="agent-empty-sub">Журнал пуст — здесь появятся завершённые задачи и ваши решения</div>`;

  return `
    <div class="tab-panel tab-agents" data-tab="agents">
      <div class="agents-left-col">
        <div class="agents-hook-banner">
          <div class="agents-hook-top">
            <span class="agents-hook-title">${icons.bot(13)} <span>Локальный хук</span></span>
            <span class="agents-port-pill">127.0.0.1:${snap.port}</span>
          </div>
          <div class="agents-hook-sub">POST /hook/status · /hook/decision</div>
        </div>
        ${agCard}
        ${ocCard}
      </div>

      <div class="agents-right-col">
        <div class="agents-section-head">
          <span>Запросы на действие (${snap.pending_decisions.length})</span>
        </div>
        <div class="agents-pending-list">
          ${pendingHtml}
        </div>

        <div class="agents-section-head">
          <span>Журнал событий</span>
          ${
            snap.history.length > 0
              ? `<button type="button" class="agent-clear-btn" id="btn-agent-clear-hist">${icons.trash(11)} Очистить</button>`
              : ''
          }
        </div>
        <div class="agents-history-list">
          ${historyHtml}
        </div>
      </div>
    </div>
  `;
}
