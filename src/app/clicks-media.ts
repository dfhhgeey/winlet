import {
  mediaNext,
  mediaPlayPause,
  mediaPrev,
  mediaSeek,
  toggleMute,
} from '../core/ipc';

export function handleMediaTabClick(
  target: HTMLElement,
  event: MouseEvent,
): boolean {
    // 4. Управление плеером и громкостью
    if (target.closest('#btn-media-play')) {
      void mediaPlayPause();
      return true;
    }
    if (target.closest('#btn-media-next')) {
      void mediaNext();
      return true;
    }
    if (target.closest('#btn-media-prev')) {
      void mediaPrev();
      return true;
    }
    if (target.closest('#btn-volume-mute')) {
      void toggleMute();
      return true;
    }

    const bar = target.closest<HTMLElement>('#player-progress-bar');
    if (bar && bar.dataset.canSeek === '1') {
      const durationMs = Number(bar.dataset.durationMs || '0');
      if (durationMs > 0) {
        const rect = bar.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        void mediaSeek(ratio * durationMs);
      }
    }

  return false;
}
