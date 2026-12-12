import { tr } from '../../core/i18n';
import type {
  CitySearchResult,
  WeatherConfig,
  WeatherPayload,
} from '../../core/types';
import { icons } from '../../ui/icons';

export interface WeatherUiState {
  cityPickerOpen: boolean;
  searchQuery: string;
  searchResults: CitySearchResult[];
  searching: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Подбирает подходящую иконку Lucide по WMO-коду погоды и времени суток
export function getWeatherIcon(code: number, isDay: boolean, size = 15): string {
  if (code === 0 || code === 1) {
    return isDay ? icons.sun(size) : icons.moon(size);
  }
  if (code === 2) {
    return isDay ? icons.weather(size) : icons.cloudMoon(size);
  }
  if (code === 3) {
    return icons.cloud(size);
  }
  if (code === 45 || code === 48) {
    return icons.cloudFog(size);
  }
  if (code >= 51 && code <= 57) {
    return icons.cloudDrizzle(size);
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return icons.cloudRain(size);
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return icons.cloudSnow(size);
  }
  if (code >= 95) {
    return icons.cloudLightning(size);
  }
  return isDay ? icons.cloud(size) : icons.cloudMoon(size);
}

// Отрисовывает полную вкладку «Погода»
export function renderWeatherTab(
  weather: WeatherPayload | null,
  cfg: WeatherConfig,
  ui: WeatherUiState,
): string {
  if (!weather) {
    return `
      <div class="weather-view theme-cloudy" data-tab="weather">
        ${renderAmbientLayer('cloudy')}
        <div class="weather-content weather-empty">
          <div class="placeholder-icon">${icons.weather(22)}</div>
          <h3 class="placeholder-title">${tr('Загрузка прогноза Open-Meteo...', 'Loading Open-Meteo forecast...')}</h3>
          <p class="placeholder-desc">
            ${tr('Если нет интернета, можно повторить запрос позже или задать город вручную.', 'If offline, retry later or pick a city manually.')}
          </p>
          <div class="weather-empty-actions">
            <button type="button" class="btn-accent" id="btn-weather-refresh">
              ${icons.refresh(13)} ${tr('Обновить', 'Refresh')}
            </button>
            <button type="button" class="weather-ghost-btn" id="btn-weather-city-toggle">
              ${icons.search(13)} ${tr('Выбрать город', 'Choose city')}
            </button>
          </div>
          ${ui.cityPickerOpen ? renderCityPicker(cfg, ui) : ''}
        </div>
      </div>
    `;
  }

  const theme = weather.theme || (weather.is_day ? 'sunny' : 'night');
  const locModeLabel = cfg.auto_location ? tr('Авто', 'Auto') : tr('Вручную', 'Manual');
  const staleBadge = weather.stale
    ? `<span class="weather-badge is-stale" title="${tr('Нет подключения к сети — показан последний кэш', 'Offline — showing last cached forecast')}">${tr('Офлайн', 'Offline')}</span>`
    : `<span class="weather-badge">${locModeLabel}</span>`;

  const rainBanner = weather.rain_alert
    ? `
      <div class="weather-rain-alert">
        ${icons.alertTriangle(14)}
        <span>${escapeHtml(weather.rain_alert)}</span>
      </div>
    `
    : '';

  const hourlyHtml = weather.hourly
    .slice(0, 12)
    .map(
      (h, idx) => `
        <div class="weather-hour-item ${idx === 0 ? 'is-now' : ''}">
          <div class="weather-hour-time">${escapeHtml(h.hour_label)}</div>
          <div class="weather-hour-icon">${getWeatherIcon(h.weather_code, h.is_day, 15)}</div>
          <div class="weather-hour-temp">${h.temp_c}°</div>
          ${
            h.precip_prob >= 20
              ? `<div class="weather-hour-prob">${h.precip_prob}%</div>`
              : `<div class="weather-hour-prob is-empty">·</div>`
          }
        </div>
      `,
    )
    .join('');

  // Вычисляем глобальный диапазон температур за неделю для шкалы диапазона
  const weekMin = Math.min(...weather.daily.map((d) => d.temp_min), weather.today_min);
  const weekMax = Math.max(...weather.daily.map((d) => d.temp_max), weather.today_max);
  const span = Math.max(1, weekMax - weekMin);

  const dailyHtml = weather.daily
    .slice(0, 7)
    .map((d) => {
      const leftPct = ((d.temp_min - weekMin) / span) * 100;
      const widthPct = Math.max(10, ((d.temp_max - d.temp_min) / span) * 100);
      return `
        <div class="weather-day-row">
          <span class="weather-day-name">${escapeHtml(d.day_label)}</span>
          <span class="weather-day-icon">${getWeatherIcon(d.weather_code, true, 14)}</span>
          <span class="weather-day-prob">${d.precip_prob >= 20 ? `${d.precip_prob}%` : ''}</span>
          <span class="weather-day-min">${d.temp_min}°</span>
          <span class="weather-day-bar">
            <span class="weather-day-bar-fill" style="left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%"></span>
          </span>
          <span class="weather-day-max">${d.temp_max}°</span>
        </div>
      `;
    })
    .join('');

  const windRotate = (weather.wind_dir_deg + 180) % 360;
  const humidityNote =
    weather.humidity < 30
      ? tr('Сухой воздух', 'Dry air')
      : weather.humidity <= 65
        ? tr('Комфортно', 'Comfortable')
        : tr('Повышенная', 'Humid');
  const windUnit = tr('м/с', 'm/s');
  const mmUnit = tr('мм', 'mm');

  return `
    <div class="weather-view theme-${escapeHtml(theme)}" data-tab="weather">
      ${renderAmbientLayer(theme)}

      <div class="weather-content">
        <div class="weather-topbar">
          <div class="weather-loc-group">
            <button type="button" class="weather-city-btn" id="btn-weather-city-toggle" title="${tr('Изменить город', 'Change city')}">
              ${icons.mapPin(13)}
              <span>${escapeHtml(weather.city)}</span>
            </button>
            ${staleBadge}
          </div>

          <div class="weather-top-actions">
            <button type="button" class="weather-icon-btn" id="btn-weather-city-search-icon" title="${tr('Выбрать город', 'Choose city')}">
              ${icons.search(13)}
            </button>
            <button type="button" class="weather-icon-btn" id="btn-weather-refresh" title="${tr('Обновить погоду', 'Refresh weather')}">
              ${icons.refresh(13)}
            </button>
          </div>
        </div>

        ${ui.cityPickerOpen ? renderCityPicker(cfg, ui) : ''}
        ${rainBanner}

        <div class="weather-scroll">
          <div class="weather-hero">
            <div class="weather-hero-left">
              <div class="weather-hero-icon">${getWeatherIcon(weather.weather_code, weather.is_day, 38)}</div>
              <div class="weather-hero-temp">${weather.temp_c}°</div>
            </div>
            <div class="weather-hero-right">
              <div class="weather-hero-cond">${escapeHtml(weather.condition)}</div>
              <div class="weather-hero-meta">${tr('Ощущается как', 'Feels like')} ${weather.feels_like_c}°</div>
              <div class="weather-hero-meta">${tr('Макс', 'High')} ${weather.today_max}° · ${tr('Мин', 'Low')} ${weather.today_min}°</div>
            </div>
          </div>

          <div class="weather-section">
            <div class="weather-hourly-strip">${hourlyHtml}</div>
          </div>

          <div class="weather-metrics-grid">
            <div class="weather-metric-card">
              <div class="wcard-head">${icons.wind(13)} ${tr('Ветер', 'Wind')}</div>
              <div class="wcard-val">
                <span>${weather.wind_speed_ms} ${windUnit}</span>
                <span class="wind-dir-badge">
                  <span class="wind-arrow" style="transform: rotate(${windRotate}deg)">${icons.navArrow(11)}</span>
                  ${escapeHtml(weather.wind_dir_label)}
                </span>
              </div>
            </div>

            <div class="weather-metric-card">
              <div class="wcard-head">${icons.droplets(13)} ${tr('Влажность', 'Humidity')}</div>
              <div class="wcard-val">${weather.humidity}%</div>
              <div class="wcard-note">${humidityNote}</div>
            </div>

            <div class="weather-metric-card">
              <div class="wcard-head">${icons.gauge(13)} ${tr('Давление', 'Pressure')}</div>
              <div class="wcard-val">${weather.pressure_mmhg} ${mmUnit}</div>
              <div class="wcard-note">${weather.pressure_hpa} ${tr('гПа', 'hPa')}</div>
            </div>

            <div class="weather-metric-card">
              <div class="wcard-head">${icons.sunrise(13)} ${tr('Солнце', 'Sun')}</div>
              <div class="wcard-val wcard-sun-val">↑ ${escapeHtml(weather.sunrise)}</div>
              <div class="wcard-note">${icons.sunset(11)} ↓ ${escapeHtml(weather.sunset)}</div>
            </div>

            <div class="weather-metric-card">
              <div class="wcard-head">${icons.umbrella(13)} ${tr('Осадки', 'Precipitation')}</div>
              <div class="wcard-val">${weather.precip_mm} ${mmUnit}</div>
              <div class="wcard-note">${tr('Сегодня', 'Today')} ${weather.daily_precip_mm} ${mmUnit} · ${weather.precip_prob}%</div>
            </div>

            <div class="weather-metric-card">
              <div class="wcard-head">${icons.sun(13)} ${tr('УФ-индекс', 'UV Index')}</div>
              <div class="wcard-val">${weather.uv_index}</div>
              <div class="wcard-note">${escapeHtml(weather.uv_label)}</div>
            </div>
          </div>

          <div class="weather-daily-card">
            <div class="weather-daily-title">${tr('Прогноз на 7 дней', '7-Day Forecast')}</div>
            <div class="weather-daily-list">${dailyHtml}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCityPicker(cfg: WeatherConfig, ui: WeatherUiState): string {
  const resultsHtml = ui.searching
    ? `<div class="weather-city-status">${tr('Поиск городов...', 'Searching cities...')}</div>`
    : ui.searchResults.length > 0
      ? ui.searchResults
          .map(
            (city, idx) => `
              <button type="button" class="weather-city-option" data-city-idx="${idx}">
                <span class="wcity-name">${escapeHtml(city.name)}</span>
                <span class="wcity-sub">${escapeHtml([city.admin1, city.country].filter(Boolean).join(', '))}</span>
              </button>
            `,
          )
          .join('')
      : ui.searchQuery.trim().length >= 2
        ? `<div class="weather-city-status">${tr('Ничего не найдено', 'No cities found')}</div>`
        : '';

  return `
    <div class="weather-city-picker">
      <div class="weather-city-input-row">
        <input
          type="text"
          id="weather-city-input"
          class="weather-city-input"
          placeholder="${tr('Введите город (например, Москва)...', 'Enter city (e.g., London)...')}"
          value="${escapeHtml(ui.searchQuery)}"
          autocomplete="off"
        />
        <button
          type="button"
          class="weather-auto-btn ${cfg.auto_location ? 'is-active' : ''}"
          id="btn-weather-auto-ip"
          title="${tr('Определять город по IP', 'Detect city by IP')}"
        >
          ${tr('Авто по IP', 'Auto IP')}
        </button>
        <button type="button" class="weather-icon-btn" id="btn-weather-city-close" title="${tr('Закрыть', 'Close')}">
          ${icons.close(13)}
        </button>
      </div>
      ${resultsHtml ? `<div class="weather-city-results">${resultsHtml}</div>` : ''}
    </div>
  `;
}

function renderAmbientLayer(theme: string): string {
  if (theme === 'rain' || theme === 'storm') {
    return `
      <div class="weather-ambient is-rain" aria-hidden="true">
        <span></span><span></span><span></span><span></span><span></span><span></span>
      </div>
    `;
  }
  if (theme === 'snow') {
    return `
      <div class="weather-ambient is-snow" aria-hidden="true">
        <span></span><span></span><span></span><span></span><span></span><span></span>
      </div>
    `;
  }
  if (theme === 'night') {
    return `
      <div class="weather-ambient is-night" aria-hidden="true">
        <span></span><span></span><span></span><span></span><span></span>
      </div>
    `;
  }
  if (theme === 'sunny') {
    return `<div class="weather-ambient is-sunny" aria-hidden="true"></div>`;
  }
  return `<div class="weather-ambient is-cloudy" aria-hidden="true"></div>`;
}
