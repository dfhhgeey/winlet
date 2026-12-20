import { tr } from '../core/i18n';
import {
  getUpdateState,
  installAvailableUpdate,
  listenUpdateAvailable,
} from '../core/ipc';
import type { IslandController } from '../core/state-machine';
import type { UpdateInfoPayload } from '../core/types';

/**
 * Показывает ненавязчивое уведомление в пилюле, когда на GitHub Releases
 * найдена более новая версия Winlet (с кнопкой «Обновить»).
 */
export async function bindUpdateNotifications(controller: IslandController): Promise<void> {
  let notifiedVersion: string | null = null;

  const showIfNew = (info: UpdateInfoPayload): void => {
    if (info.status !== 'available' || !info.latest_version) return;
    if (info.latest_version === notifiedVersion) return;
    notifiedVersion = info.latest_version;

    const ver = info.latest_version;
    controller.showNotification({
      title: tr(`Доступно обновление ${ver}`, `Update ${ver} available`),
      subtitle: info.is_portable
        ? tr('Скачать portable-архив с GitHub', 'Download portable zip from GitHub')
        : tr('Скачать и установить с GitHub', 'Download & install from GitHub'),
      actionLabel: tr('Обновить', 'Update'),
      durationMs: 7000,
      onAction: () => {
        void installAvailableUpdate()
          .then((msg) => {
            controller.showNotification({
              title: tr('Обновление Winlet', 'Winlet Update'),
              subtitle: msg,
              durationMs: 3600,
            });
          })
          .catch((err) => {
            controller.showNotification({
              title: tr('Ошибка обновления', 'Update failed'),
              subtitle: String(err),
              durationMs: 4200,
            });
          });
      },
    });
  };

  const initial = await getUpdateState().catch(() => null);
  if (initial) {
    showIfNew(initial);
  }

  await listenUpdateAvailable((info) => {
    showIfNew(info);
  });
}
