/** Accumulates wall-clock time and runs whole fixed-length steps. */
export class FixedStepper {
  private acc = 0;

  constructor(
    private readonly stepMs: number,
    private readonly maxSteps: number,
  ) {}

  /** Runs up to maxSteps steps; leftover time beyond the cap is dropped. Returns steps run. */
  advance(dtMs: number, step: () => void): number {
    this.acc += dtMs;
    let n = 0;
    while (this.acc >= this.stepMs && n < this.maxSteps) {
      step();
      this.acc -= this.stepMs;
      n++;
    }
    if (this.acc >= this.stepMs) this.acc = 0;
    return n;
  }
}
