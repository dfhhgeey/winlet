import { listenOutsideClick, listenPointerState, updateHitRegion } from './ipc';
import { buildLiquidIslandPath } from './liquid-shape';
import {
  SPRING_COLLAPSE,
  SPRING_EXPAND,
  SPRING_WAVE,
  SpringValue,
} from './spring';
import type {
  AppConfig,
  IslandGeometry,
  IslandState,
  NotificationPayload,
  TabId,
} from './types';

// Размеры виртуального полотна окна (совпадают с tauri.conf.json: 720x520)
export const CANVAS_WIDTH = 720;
export const CANVAS_HEIGHT = 520;
export const ISLAND_TOP_Y = 10;
export const CANVAS_BOTTOM_Y = ISLAND_TOP_Y + 452;

export interface IslandCallbacks {
  onStateChange: (state: IslandState) => void;
  onContentVisibilityChange: (visible: boolean) => void;
  onNotificationShow: (payload: NotificationPayload) => void;
  onTabChange: (tab: TabId) => void;
  onExpandedSettled?: () => void;
  onFrameGeometry?: (x: number, y: number, width: number, height: number, radius: number) => void;
}

/**
 * Конечный автомат острова: управляет переходами состояний,
 * задержками наведения (120/400 мс), пружинной физикой и синхронизацией hit-region с Rust
 */
export class IslandController {
  private state: IslandState = 'idle';
  private activeTab: TabId = 'home';
  private pointerInside = false;
  private pinnedOpen = false;
  private idleWidth = 226;

  private expandTimer: number | null = null;
  private collapseTimer: number | null = null;
  private contentTimer: number | null = null;
  private notificationTimer: number | null = null;
  private compactTimer: number | null = null;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private suppressExpandUntil = 0;
  private ignoreOutsideClickUntil = 0;
  private notifSticky = false;
  private notifGeometry: IslandGeometry = { width: 396, height: 48, radius: 24 };

  private readonly widthSpring: SpringValue;
  private readonly heightSpring: SpringValue;
  private readonly radiusSpring: SpringValue;
  private readonly waveSpring: SpringValue;

  private readonly bgPath: SVGPathElement;
  private readonly clipPath: SVGPathElement;
  private readonly pulsePath: SVGPathElement | null;
  private readonly surfaceEl: HTMLElement;
  private readonly callbacks: IslandCallbacks;
  private config: AppConfig;
  private lastBeatImpulseAt = 0;

  constructor(
    bgPath: SVGPathElement,
    clipPath: SVGPathElement,
    surfaceEl: HTMLElement,
    config: AppConfig,
    callbacks: IslandCallbacks,
    pulsePath: SVGPathElement | null = null,
  ) {
    this.bgPath = bgPath;
    this.clipPath = clipPath;
    this.pulsePath = pulsePath;
    this.surfaceEl = surfaceEl;
    this.config = config;
    this.callbacks = callbacks;

    const initial = this.getGeometry('idle');
    this.widthSpring = new SpringValue(initial.width, SPRING_EXPAND);
    this.heightSpring = new SpringValue(initial.height, SPRING_EXPAND);
    this.radiusSpring = new SpringValue(initial.radius, SPRING_EXPAND);
    this.waveSpring = new SpringValue(0, SPRING_WAVE);

    this.applyFrame(initial.width, initial.height, initial.radius, 0);
    this.syncHitRegion(initial.width, initial.height, false);
  }

  public async init(): Promise<void> {
    await listenPointerState(({ inside }) => {
      this.handlePointerState(inside);
    });
    await listenOutsideClick(() => {
      this.handleOutsideClick();
    });

    // Локальный fallback для отладки в браузере (вне Tauri)
    this.surfaceEl.addEventListener('mouseenter', () => {
      if (!('__TAURI_INTERNALS__' in window)) {
        this.handlePointerState(true);
      }
    });
    this.surfaceEl.addEventListener('mouseleave', () => {
      if (!('__TAURI_INTERNALS__' in window)) {
        this.handlePointerState(false);
      }
    });
  }

  public getState(): IslandState {
    return this.state;
  }

  public getActiveTab(): TabId {
    return this.activeTab;
  }

  public setActiveTab(tab: TabId): void {
    if (this.activeTab === tab) return;
    this.activeTab = tab;
    this.callbacks.onTabChange(tab);
  }

  public updateConfig(config: AppConfig): void {
    const prevScale = this.config.pill_scale ?? 1.0;
    const prevAnchor = this.config.island_position?.anchor || 'center';
    const prevExpandUp = Boolean(
      this.config.island_position?.floating && this.config.island_position?.expand_up,
    );
    this.config = config;
    const nextScale = config.pill_scale ?? 1.0;
    const nextAnchor = config.island_position?.anchor || 'center';
    const nextExpandUp = Boolean(
      config.island_position?.floating && config.island_position?.expand_up,
    );
    if (this.isClickMode()) {
      if (this.expandTimer !== null) {
        window.clearTimeout(this.expandTimer);
        this.expandTimer = null;
      }
      if (this.collapseTimer !== null) {
        window.clearTimeout(this.collapseTimer);
        this.collapseTimer = null;
      }
    }
    if (nextAnchor !== prevAnchor || nextExpandUp !== prevExpandUp) {
      const target = this.getGeometry(this.state);
      this.applyFrame(this.widthSpring.value, this.heightSpring.value, this.radiusSpring.value, 0);
      this.syncHitRegion(target.width, target.height, this.state === 'expanded');
    }
    if (Math.abs(nextScale - prevScale) > 0.005 && this.state === 'idle') {
      const target = this.getGeometry('idle');
      this.widthSpring.setTarget(target.width);
      this.heightSpring.setTarget(target.height);
      this.radiusSpring.setTarget(target.radius);
      this.syncHitRegion(target.width, target.height, false);
      this.startLoop();
    }
  }

  // Фиксирует панель раскрытой (например, на время системного диалога выбора файла или перетаскивания)
  public setPinnedOpen(pinned: boolean): void {
    this.pinnedOpen = pinned;
    if (pinned) {
      if (this.collapseTimer !== null) {
        window.clearTimeout(this.collapseTimer);
        this.collapseTimer = null;
      }
      if (this.state !== 'expanded') {
        this.transitionTo('expanded');
      }
    } else if (
      !this.isClickMode() &&
      !this.pointerInside &&
      this.state === 'expanded' &&
      this.collapseTimer === null
    ) {
      this.collapseTimer = window.setTimeout(() => {
        this.collapseTimer = null;
        if (!this.pointerInside && !this.pinnedOpen && this.state === 'expanded') {
          this.transitionTo('idle');
        }
      }, this.config.collapse_delay_ms);
    }
  }

  // Плавно подстраивает ширину пилюли под включённые виджеты без скачков
  public setIdleWidth(targetWidth: number): void {
    const quantized = Math.max(150, Math.min(560, Math.round(targetWidth / 4) * 4));
    if (Math.abs(quantized - this.idleWidth) < 4) return;

    this.idleWidth = quantized;
    if (this.state === 'idle') {
      this.widthSpring.setConfig(SPRING_EXPAND);
      this.widthSpring.setTarget(this.idleWidth);
      this.syncHitRegion(this.idleWidth, this.getGeometry('idle').height, false);
      this.startLoop();
    }
  }

  // Показывает компактный плеер на 2–3 секунды при смене трека
  public showCompactMedia(durationMs = 2600): void {
    if (this.state === 'expanded' || this.state === 'notification') {
      return;
    }
    if (this.compactTimer !== null) {
      window.clearTimeout(this.compactTimer);
      this.compactTimer = null;
    }

    this.transitionTo('compact');
    this.compactTimer = window.setTimeout(() => {
      this.compactTimer = null;
      if (this.state === 'compact') {
        const allowExpand =
          (!this.isClickMode() &&
            this.pointerInside &&
            performance.now() >= this.suppressExpandUntil) ||
          this.pinnedOpen;
        this.transitionTo(allowExpand ? 'expanded' : 'idle');
      }
    }, durationMs);
  }

  // Временно запрещает раскрытие панели по наведению (например, после клика по уведомлению или возврата оверлея)
  public suppressExpand(durationMs: number): void {
    this.suppressExpandUntil = Math.max(
      this.suppressExpandUntil,
      performance.now() + durationMs,
    );
    if (this.expandTimer !== null) {
      window.clearTimeout(this.expandTimer);
      this.expandTimer = null;
    }
  }

  // Показывает временное уведомление и автоматически возвращает в Idle
  public showNotification(payload: NotificationPayload): void {
    this.clearTimers();
    if (this.contentTimer !== null) {
      window.clearTimeout(this.contentTimer);
      this.contentTimer = null;
    }
    this.pinnedOpen = false;
    this.suppressExpand(1200);
    this.callbacks.onContentVisibilityChange(false);
    this.callbacks.onNotificationShow(payload);

    const hasMulti = Boolean(payload.buttons && payload.buttons.length > 0);
    const stacked = Boolean(payload.buttons && payload.buttons.length > 2);
    this.notifSticky = Boolean(payload.sticky);
    this.notifGeometry = hasMulti
      ? { width: 540, height: stacked ? 86 : 56, radius: 24 }
      : { width: 396, height: 48, radius: 24 };

    if (this.state === 'notification') {
      const target = this.getGeometry('notification');
      this.widthSpring.setTarget(target.width);
      this.heightSpring.setTarget(target.height);
      this.radiusSpring.setTarget(target.radius);
      this.syncHitRegion(target.width, target.height, false);
      this.callbacks.onStateChange('notification');
      this.startLoop();
    } else {
      this.transitionTo('notification');
    }

    const rawDuration = payload.durationMs ?? 3400;
    const duration = payload.actionLabel ? Math.max(rawDuration, 5000) : rawDuration;

    // Интерактивный запрос ИИ-агента (sticky) ждёт клика пользователя или таймаута (durationMs)
    if (!this.pointerInside || this.notifSticky) {
      this.notificationTimer = window.setTimeout(() => {
        this.notificationTimer = null;
        if (this.state === 'notification') {
          this.notifSticky = false;
          this.suppressExpand(900);
          this.transitionTo(this.pinnedOpen ? 'expanded' : 'idle');
        }
      }, duration);
    }
  }

  public dismissNotification(): void {
    this.notifSticky = false;
    if (this.notificationTimer !== null) {
      window.clearTimeout(this.notificationTimer);
      this.notificationTimer = null;
    }
    if (this.state !== 'notification') {
      return;
    }
    if (this.contentTimer !== null) {
      window.clearTimeout(this.contentTimer);
      this.contentTimer = null;
    }
    this.suppressExpand(1200);
    this.transitionTo(this.pinnedOpen ? 'expanded' : 'idle');
  }

  // Мгновенно сворачивает остров в Idle без зависшей анимации при скрытии окна WebView2
  public forceIdle(): void {
    this.clearTimers();
    if (this.contentTimer !== null) {
      window.clearTimeout(this.contentTimer);
      this.contentTimer = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.pinnedOpen = false;
    this.pointerInside = false;
    this.suppressExpand(1200);
    this.callbacks.onContentVisibilityChange(false);
    this.state = 'idle';

    const target = this.getGeometry('idle');
    this.widthSpring.snap(target.width);
    this.heightSpring.snap(target.height);
    this.radiusSpring.snap(target.radius);
    this.waveSpring.snap(0);

    this.applyFrame(target.width, target.height, target.radius, 0);
    this.syncHitRegion(target.width, target.height, false);
    this.callbacks.onStateChange('idle');
  }

  private getGeometry(state: IslandState): IslandGeometry {
    const scale = Math.max(0.85, Math.min(1.15, this.config.pill_scale ?? 1.0));
    switch (state) {
      case 'idle': {
        const h = Math.round(36 * scale);
        const w = Math.min(580, Math.round(this.idleWidth * scale));
        return { width: w, height: h, radius: Math.round(h / 2) };
      }
      case 'compact':
        return { width: 344, height: 48, radius: 24 };
      case 'notification':
        return this.notifGeometry;
      case 'expanded':
        return { width: 704, height: 452, radius: 28 };
    }
  }

  // Раскрытие острова по клику ЛКМ в режиме «По клику»
  public expandByClick(): void {
    if (this.state === 'notification') return;
    this.clearTimers();
    this.ignoreOutsideClickUntil = performance.now() + 260;
    if (this.state !== 'expanded') {
      this.transitionTo('expanded');
    }
  }

  // Явное сворачивание острова (кнопка закрытия, Escape или клик вне острова)
  public collapseByUser(): void {
    this.clearTimers();
    this.pinnedOpen = false;
    this.suppressExpand(300);
    if (this.state === 'expanded' || this.state === 'compact') {
      this.transitionTo('idle');
    }
  }

  public handleOutsideClick(): void {
    if (!this.isClickMode()) return;
    if (this.state !== 'expanded' || this.pinnedOpen || this.pointerInside) return;
    if (performance.now() < this.ignoreOutsideClickUntil) return;
    this.collapseByUser();
  }

  private isClickMode(): boolean {
    return this.config.expand_mode === 'click';
  }

  private isExpandUp(): boolean {
    return Boolean(
      this.config.island_position?.floating && this.config.island_position?.expand_up,
    );
  }

  private getVerticalY(height: number): number {
    return this.isExpandUp() ? Math.max(ISLAND_TOP_Y, CANVAS_BOTTOM_Y - height) : ISLAND_TOP_Y;
  }

  private handlePointerState(inside: boolean): void {
    this.pointerInside = inside;

    // Пока показано уведомление — курсор не раскрывает меню (держим тост под мышью до клика или ухода)
    if (this.state === 'notification') {
      if (this.expandTimer !== null) {
        window.clearTimeout(this.expandTimer);
        this.expandTimer = null;
      }
      if (this.contentTimer !== null) {
        window.clearTimeout(this.contentTimer);
        this.contentTimer = null;
      }
      if (inside) {
        if (!this.notifSticky && this.notificationTimer !== null) {
          window.clearTimeout(this.notificationTimer);
          this.notificationTimer = null;
        }
      } else if (!this.notifSticky && this.notificationTimer === null) {
        this.notificationTimer = window.setTimeout(() => {
          this.notificationTimer = null;
          if (this.state === 'notification') {
            this.suppressExpand(900);
            this.transitionTo(this.pinnedOpen ? 'expanded' : 'idle');
          }
        }, 1000);
      }
      return;
    }

    // В режиме «По клику ЛКМ» наведение и уход курсора не открывают и не закрывают панель
    if (this.isClickMode()) {
      if (this.expandTimer !== null) {
        window.clearTimeout(this.expandTimer);
        this.expandTimer = null;
      }
      if (this.collapseTimer !== null) {
        window.clearTimeout(this.collapseTimer);
        this.collapseTimer = null;
      }
      return;
    }

    if (inside) {
      if (this.collapseTimer !== null) {
        window.clearTimeout(this.collapseTimer);
        this.collapseTimer = null;
      }
      if (performance.now() < this.suppressExpandUntil) {
        return;
      }

      if (this.state !== 'expanded' && this.expandTimer === null) {
        this.expandTimer = window.setTimeout(() => {
          this.expandTimer = null;
          if (
            this.state !== 'notification' &&
            this.pointerInside &&
            performance.now() >= this.suppressExpandUntil
          ) {
            if (this.compactTimer !== null) {
              window.clearTimeout(this.compactTimer);
              this.compactTimer = null;
            }
            this.transitionTo('expanded');
          }
        }, this.config.expand_delay_ms);
      }
    } else {
      if (this.expandTimer !== null) {
        window.clearTimeout(this.expandTimer);
        this.expandTimer = null;
      }

      if (this.pinnedOpen) {
        return;
      }

      if (this.state === 'expanded' && this.collapseTimer === null) {
        this.collapseTimer = window.setTimeout(() => {
          this.collapseTimer = null;
          if (!this.pointerInside && !this.pinnedOpen && this.state === 'expanded') {
            this.transitionTo('idle');
          }
        }, this.config.collapse_delay_ms);
      }
    }
  }

  private transitionTo(nextState: IslandState): void {
    if (this.state === nextState) return;

    const prevState = this.state;
    this.state = nextState;

    const target = this.getGeometry(nextState);
    const expanding = target.height > this.heightSpring.value;
    const speedScale = Math.max(0.5, Math.min(2.0, this.config.animation_speed));
    const baseCfg = expanding ? SPRING_EXPAND : SPRING_COLLAPSE;
    const scaledCfg = {
      stiffness: baseCfg.stiffness * speedScale * speedScale,
      damping: baseCfg.damping * speedScale,
      mass: baseCfg.mass,
    };

    this.widthSpring.setConfig(scaledCfg);
    this.heightSpring.setConfig(scaledCfg);
    this.radiusSpring.setConfig(scaledCfg);

    this.widthSpring.setTarget(target.width);
    this.heightSpring.setTarget(target.height);
    this.radiusSpring.setTarget(target.radius);

    // Импульс «жидкой» волны на нижней кромке при резкой смене высоты
    const heightDelta = target.height - this.heightSpring.value;
    if (Math.abs(heightDelta) > 20) {
      this.waveSpring.impulse(expanding ? 260 : -150);
    } else {
      this.waveSpring.impulse(expanding ? 95 : -65);
    }

    // Немедленно расширяем/обновляем hit-region, чтобы курсор не выпал во время раскрытия
    this.syncHitRegion(target.width, target.height, nextState === 'expanded');

    // Управляем отложенным появлением содержимого вкладок (fade + slide после начала раскрытия)
    if (this.contentTimer !== null) {
      window.clearTimeout(this.contentTimer);
      this.contentTimer = null;
    }

    if (nextState === 'expanded') {
      this.callbacks.onContentVisibilityChange(false);
      this.contentTimer = window.setTimeout(() => {
        this.contentTimer = null;
        if (this.state === 'expanded') {
          this.callbacks.onContentVisibilityChange(true);
        }
      }, 95);
    } else if (prevState === 'expanded') {
      this.callbacks.onContentVisibilityChange(false);
    }

    this.callbacks.onStateChange(nextState);
    this.startLoop();
  }

  private clearTimers(): void {
    if (this.expandTimer !== null) {
      window.clearTimeout(this.expandTimer);
      this.expandTimer = null;
    }
    if (this.collapseTimer !== null) {
      window.clearTimeout(this.collapseTimer);
      this.collapseTimer = null;
    }
    if (this.notificationTimer !== null) {
      window.clearTimeout(this.notificationTimer);
      this.notificationTimer = null;
    }
    if (this.compactTimer !== null) {
      window.clearTimeout(this.compactTimer);
      this.compactTimer = null;
    }
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    const dt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;

    this.widthSpring.step(dt);
    this.heightSpring.step(dt);
    this.radiusSpring.step(dt);
    this.waveSpring.step(dt);

    const w = this.widthSpring.value;
    const h = this.heightSpring.value;
    const r = this.radiusSpring.value;
    const wave = Math.max(-12, Math.min(18, this.waveSpring.value));

    this.applyFrame(w, h, r, wave);

    const settled =
      this.widthSpring.isSettled() &&
      this.heightSpring.isSettled() &&
      this.radiusSpring.isSettled() &&
      this.waveSpring.isSettled(0.05);

    if (settled) {
      this.rafId = null;
      const target = this.getGeometry(this.state);
      this.applyFrame(target.width, target.height, target.radius, 0);
      this.syncHitRegion(target.width, target.height, this.state === 'expanded');
      if (this.state === 'expanded') {
        this.callbacks.onExpandedSettled?.();
      }
      return;
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };

  // Мягкий упругий импульс нижней кромки острова в такт сильному биту музыки (только в Idle)
  public pulseBeatEdge(beat: number): void {
    if (this.state !== 'idle' || beat < 0.28) return;
    const now = performance.now();
    if (now - this.lastBeatImpulseAt < 260) return;
    this.lastBeatImpulseAt = now;

    this.waveSpring.setConfig(SPRING_WAVE);
    this.waveSpring.impulse(Math.min(26, beat * 28));
    this.startLoop();
  }

  private getHorizontalX(width: number): number {
    const anchor = this.config.island_position?.anchor || 'center';
    if (anchor === 'left') return 8;
    if (anchor === 'right') return Math.max(8, CANVAS_WIDTH - width - 8);
    return (CANVAS_WIDTH - width) / 2;
  }

  // Возвращает текущую геометрию острова (удобно для обновления гирлянды при смене настроек)
  public getCurrentGeometry(): { x: number; y: number; width: number; height: number; radius: number } {
    const width = this.widthSpring.value;
    const height = this.heightSpring.value;
    const radius = this.radiusSpring.value;
    return {
      x: this.getHorizontalX(width),
      y: this.getVerticalY(height),
      width,
      height,
      radius,
    };
  }

  private applyFrame(width: number, height: number, radius: number, waveAmp: number): void {
    const x = this.getHorizontalX(width);
    const y = this.getVerticalY(height);
    const effectiveWave = this.isExpandUp() ? 0 : waveAmp;

    const path = buildLiquidIslandPath(x, y, width, height, radius, effectiveWave);
    this.bgPath.setAttribute('d', path);
    this.clipPath.setAttribute('d', path);
    this.pulsePath?.setAttribute('d', path);

    this.surfaceEl.style.left = `${x.toFixed(2)}px`;
    this.surfaceEl.style.top = `${y.toFixed(2)}px`;
    this.surfaceEl.style.width = `${width.toFixed(2)}px`;
    this.surfaceEl.style.height = `${height.toFixed(2)}px`;
    this.callbacks.onFrameGeometry?.(x, y, width, height, radius);
  }

  // Повторно синхронизирует активную область hit-test после смены монитора/DPI
  public refreshHitRegion(): void {
    const target = this.getGeometry(this.state);
    this.syncHitRegion(target.width, target.height, this.state === 'expanded');
  }

  private syncHitRegion(width: number, height: number, expanded: boolean): void {
    const x = this.getHorizontalX(width);
    const y = this.getVerticalY(height);
    void updateHitRegion(x, y, width, height, expanded);
  }
}
