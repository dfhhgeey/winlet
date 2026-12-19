import { tr } from '../../core/i18n';
import type {
  LyricLine,
  LyricsPayload,
  MediaStatePayload,
  VolumePayload,
} from '../../core/types';
import { icons } from '../../ui/icons';
import type { CoverPalette } from './color';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Вычисляет текущую позицию воспроизведения в мс с учётом времени, прошедшего с последнего снимка
export function computeCurrentPositionMs(media: MediaStatePayload): number {
  if (!media.active) return 0;
  let pos = media.position_ms;
  if (media.is_playing && media.timeline_updated_at_ms > 0) {
    const elapsed = Math.max(0, Date.now() - media.timeline_updated_at_ms);
    pos += elapsed;
  }
  if (media.duration_ms > 0) {
    return Math.min(pos, media.duration_ms);
  }
  return pos;
}

// Форматирует миллисекунды в "m:ss"
export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

// Ищет индекс активной строки синхронизированного текста песни
export function findActiveLyricIndex(lines: LyricLine[], posMs: number): number {
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time_ms <= posMs + 150) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

// Рисует 4-полосный анимированный эквалайзер (анимация работает только при isPlaying === true)
export function renderEqualizerHtml(isPlaying: boolean, colorRgb?: string): string {
  const style = colorRgb ? `style="--eq-color: rgb(${colorRgb});"` : '';
  return `
    <span class="eq-bars ${isPlaying ? 'is-playing' : ''}" ${style} aria-hidden="true">
      <span></span><span></span><span></span><span></span>
    </span>
  `;
}

// Отрисовывает компактный плеер при смене трека (Compact state)
export function renderCompactPlayer(
  slot: HTMLElement,
  media: MediaStatePayload,
  palette: CoverPalette,
): void {
  const cover = media.thumbnail
    ? `<img class="compact-cover" src="${media.thumbnail}" alt="" />`
    : `<div class="compact-cover compact-cover-fallback">${icons.music(15)}</div>`;

  const artistText = media.artist.trim();
  const title = escapeHtml(media.title || tr('Без названия', 'Untitled'));
  const artistHtml = artistText
    ? `<div class="compact-artist">${escapeHtml(artistText)}</div>`
    : '';

  slot.innerHTML = `
    <div class="compact-player" style="--media-glow-1: ${palette.primary}; --media-glow-2: ${palette.secondary};">
      ${cover}
      <div class="compact-meta">
        <div class="compact-title">${title}</div>
        ${artistHtml}
      </div>
      ${renderEqualizerHtml(media.is_playing, palette.primary)}
    </div>
  `;
}

// Рендерит большой плеер в левой колонке вкладки «Главная»
export function renderHomePlayer(
  media: MediaStatePayload,
  volume: VolumePayload,
  lyrics: LyricsPayload | null,
  palette: CoverPalette,
): string {
  const volIcon =
    volume.muted || volume.level === 0
      ? icons.volumeMute(14)
      : volume.level < 45
        ? icons.volumeLow(14)
        : icons.volumeHigh(14);

  const volumeHtml = `
    <div class="volume-control">
      <button type="button" class="player-icon-btn player-icon-btn-sm" id="btn-volume-mute" title="${tr('Звук (вкл/выкл)', 'Mute / unmute')}">
        ${volIcon}
      </button>
      <input
        type="range"
        id="volume-slider"
        class="volume-slider"
        min="0"
        max="100"
        value="${volume.muted ? 0 : volume.level}"
        aria-label="${tr('Громкость', 'Volume')}"
      />
      <span class="volume-pct" id="volume-pct">${volume.muted ? 0 : volume.level}%</span>
    </div>
  `;

  if (!media.active) {
    return `
      <section class="player-card player-card-empty">
        <div class="player-empty-top">
          <div class="player-cover player-cover-fallback">${icons.music(22)}</div>
          <div>
            <div class="player-empty-title">${tr('Музыка не играет', 'Nothing playing')}</div>
            <div class="player-empty-sub">${tr('Запустите плеер или видео в браузере', 'Start music or video playback')}</div>
          </div>
        </div>
        <div class="player-empty-bottom">
          ${volumeHtml}
        </div>
      </section>
    `;
  }

  const cover = media.thumbnail
    ? `<img class="player-cover" src="${media.thumbnail}" alt="" />`
    : `<div class="player-cover player-cover-fallback">${icons.music(22)}</div>`;

  const artistText = media.artist.trim();
  // По просьбе пользователя: если у трека нет исполнителя, полностью скрываем строку исполнителя
  const artistHtml = artistText
    ? `<div class="player-artist" title="${escapeHtml(artistText)}">${escapeHtml(artistText)}</div>`
    : '';

  const posMs = computeCurrentPositionMs(media);
  const durMs = media.duration_ms;
  const pct = durMs > 0 ? Math.min(100, Math.max(0, (posMs / durMs) * 100)) : 0;

  const hasLyrics =
    lyrics !== null &&
    lyrics.track_key === media.track_key &&
    ((lyrics.synced && lyrics.lines.length > 0) || Boolean(lyrics.plain));

  const lyricsHtml = hasLyrics ? renderLyricsBox(lyrics!, posMs) : '';

  return `
    <section
      class="player-card ${hasLyrics ? 'has-lyrics' : ''}"
      id="home-player-card"
      data-track-key="${escapeHtml(media.track_key)}"
      style="--media-glow-1: ${palette.primary}; --media-glow-2: ${palette.secondary};"
    >
      <div class="player-glow-bg" aria-hidden="true"></div>

      <div class="player-main">
        <div class="player-top-row">
          ${cover}
          <div class="player-info">
            <div class="player-source">${escapeHtml(media.source_app || tr('Медиа', 'Media'))}</div>
            <div class="player-title" title="${escapeHtml(media.title)}">${escapeHtml(media.title)}</div>
            ${artistHtml}
          </div>
        </div>

        <div class="player-progress-wrap">
          <div
            class="player-progress-bar ${media.can_seek && durMs > 0 ? 'is-seekable' : ''}"
            id="player-progress-bar"
            data-duration-ms="${durMs}"
            data-can-seek="${media.can_seek ? '1' : '0'}"
          >
            <div class="player-progress-fill" id="player-progress-fill" style="width: ${pct.toFixed(2)}%"></div>
          </div>
          <div class="player-time-row">
            <span id="player-time-cur">${formatDuration(posMs)}</span>
            <span id="player-time-dur">${durMs > 0 ? formatDuration(durMs) : '--:--'}</span>
          </div>
        </div>

        <div class="player-controls-row">
          <div class="player-transport">
            <button type="button" class="player-icon-btn" id="btn-media-prev" title="${tr('Предыдущий трек', 'Previous track')}" ${media.can_prev ? '' : 'disabled'}>
              ${icons.skipBack(15)}
            </button>
            <button type="button" class="player-play-btn" id="btn-media-play" title="${media.is_playing ? tr('Пауза', 'Pause') : tr('Воспроизвести', 'Play')}">
              ${media.is_playing ? icons.pause(16) : icons.play(16)}
            </button>
            <button type="button" class="player-icon-btn" id="btn-media-next" title="${tr('Следующий трек', 'Next track')}" ${media.can_next ? '' : 'disabled'}>
              ${icons.skipForward(15)}
            </button>
          </div>

          ${volumeHtml}
        </div>
      </div>

      ${lyricsHtml}
    </section>
  `;
}

function renderLyricsBox(lyrics: LyricsPayload, posMs: number): string {
  if (lyrics.synced && lyrics.lines.length > 0) {
    const activeIdx = findActiveLyricIndex(lyrics.lines, posMs);
    const linesHtml = lyrics.lines
      .map(
        (line, i) => `
          <div class="lyric-line ${i === activeIdx ? 'is-active' : ''}" data-lyric-idx="${i}">
            ${escapeHtml(line.text)}
          </div>
        `,
      )
      .join('');
    return `
      <div class="player-lyrics-box" id="player-lyrics-box" data-synced="1">
        <div class="player-lyrics-scroll" id="player-lyrics-scroll">${linesHtml}</div>
      </div>
    `;
  }

  return `
    <div class="player-lyrics-box" id="player-lyrics-box" data-synced="0">
      <div class="player-lyrics-scroll player-lyrics-plain">${escapeHtml(lyrics.plain ?? '')}</div>
    </div>
  `;
}

// Точечно обновляет прогресс-бар, время и активную строку текста без перерисовки плеера
export function updatePlayerTimelineDom(
  media: MediaStatePayload,
  lyrics: LyricsPayload | null,
): void {
  if (!media.active) return;

  const fillEl = document.getElementById('player-progress-fill');
  const curEl = document.getElementById('player-time-cur');
  const posMs = computeCurrentPositionMs(media);

  if (curEl) {
    curEl.textContent = formatDuration(posMs);
  }
  if (fillEl && media.duration_ms > 0) {
    const pct = Math.min(100, Math.max(0, (posMs / media.duration_ms) * 100));
    fillEl.style.width = `${pct.toFixed(2)}%`;
  }

  if (lyrics && lyrics.synced && lyrics.track_key === media.track_key && lyrics.lines.length > 0) {
    const scrollEl = document.getElementById('player-lyrics-scroll');
    if (!scrollEl) return;

    const activeIdx = findActiveLyricIndex(lyrics.lines, posMs);
    const prevActive = scrollEl.querySelector<HTMLElement>('.lyric-line.is-active');
    const nextActive =
      activeIdx >= 0
        ? scrollEl.querySelector<HTMLElement>(`[data-lyric-idx="${activeIdx}"]`)
        : null;

    if (prevActive !== nextActive) {
      prevActive?.classList.remove('is-active');
      if (nextActive) {
        nextActive.classList.add('is-active');
        nextActive.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
  }
}

// Точечно обновляет ползунок системной громкости без потери фокуса
export function updateVolumeDom(volume: VolumePayload, skipSlider = false): void {
  const slider = document.getElementById('volume-slider') as HTMLInputElement | null;
  const pctEl = document.getElementById('volume-pct');
  const muteBtn = document.getElementById('btn-volume-mute');

  const effective = volume.muted ? 0 : volume.level;
  if (slider && !skipSlider && document.activeElement !== slider) {
    slider.value = String(effective);
  }
  if (pctEl) {
    pctEl.textContent = `${effective}%`;
  }
  if (muteBtn) {
    muteBtn.innerHTML =
      volume.muted || volume.level === 0
        ? icons.volumeMute(14)
        : volume.level < 45
          ? icons.volumeLow(14)
          : icons.volumeHigh(14);
  }
}
