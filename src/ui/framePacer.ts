// Keep fractional time between refreshes (for example 60 fps on a 144 Hz display).
// Never queue catch-up frames after a slow render or a background tab.
export class FramePacer {
  private due = 0;
  private rate = 0;

  ready(now: number, fps: number): boolean {
    const step = 1000 / fps;
    if (fps !== this.rate || now - this.due >= step) {
      this.rate = fps;
      this.due = now;
    }
    if (now + 0.5 < this.due) return false;
    this.due += step;
    return true;
  }

  reset() {
    this.rate = 0;
  }
}
