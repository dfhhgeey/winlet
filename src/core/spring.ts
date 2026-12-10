// Настройки жёсткости и демпфирования пружины
export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass?: number;
}

// Пресеты пружинных анимаций для разных переходов
export const SPRING_EXPAND: SpringConfig = {
  stiffness: 290,
  damping: 24,
  mass: 1,
};

export const SPRING_COLLAPSE: SpringConfig = {
  stiffness: 250,
  damping: 26,
  mass: 1,
};

export const SPRING_WAVE: SpringConfig = {
  stiffness: 190,
  damping: 14,
  mass: 1,
};

/**
 * Физическая модель затухающей пружины (2-й закон Гука)
 * Используется для плавных переходов без линейных рывков
 */
export class SpringValue {
  public value: number;
  public velocity = 0;
  public target: number;
  private stiffness: number;
  private damping: number;
  private mass: number;

  constructor(initial: number, config: SpringConfig = SPRING_EXPAND) {
    this.value = initial;
    this.target = initial;
    this.stiffness = config.stiffness;
    this.damping = config.damping;
    this.mass = config.mass ?? 1;
  }

  public setConfig(config: SpringConfig): void {
    this.stiffness = config.stiffness;
    this.damping = config.damping;
    this.mass = config.mass ?? 1;
  }

  public setTarget(target: number): void {
    this.target = target;
  }

  // Мгновенно фиксирует значение пружины без анимации (например, перед скрытием окна)
  public snap(value: number): void {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  public impulse(deltaVelocity: number): void {
    this.velocity += deltaVelocity;
  }

  // Выполняет шаг интегрирования (с 2 подшагами для численной устойчивости)
  public step(dtSeconds: number): void {
    const clampedDt = Math.min(dtSeconds, 0.032);
    const subSteps = 2;
    const h = clampedDt / subSteps;

    for (let i = 0; i < subSteps; i++) {
      const displacement = this.value - this.target;
      const springForce = -this.stiffness * displacement;
      const dampingForce = -this.damping * this.velocity;
      const accel = (springForce + dampingForce) / this.mass;

      this.velocity += accel * h;
      this.value += this.velocity * h;
    }

    if (this.isSettled()) {
      this.value = this.target;
      this.velocity = 0;
    }
  }

  public isSettled(epsilon = 0.08): boolean {
    return (
      Math.abs(this.value - this.target) < epsilon &&
      Math.abs(this.velocity) < epsilon * 2.5
    );
  }
}
