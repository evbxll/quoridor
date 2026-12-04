import type { AutoPlay } from "./autoplay";
import { element, onPress } from "./dom";

/** The auto-play controls in the game card: the checkbox, its two options, and the countdown line with Cancel. Which can be used is drawn by `drawControls`. */
export class AutoControls {
  private readonly on = element("auto-on", HTMLInputElement);
  private readonly swap = element("auto-swap", HTMLInputElement);
  private readonly opening = element("auto-opening", HTMLInputElement);
  private readonly line = element("auto-line", HTMLElement);

  constructor(private readonly auto: AutoPlay) {
    this.on.checked = auto.enabled;
    this.swap.checked = auto.swapSides;
    this.opening.checked = auto.variedOpenings;
    this.on.addEventListener("change", () => auto.setEnabled(this.on.checked));
    this.swap.addEventListener("change", () => (auto.swapSides = this.swap.checked));
    this.opening.addEventListener("change", () => (auto.variedOpenings = this.opening.checked));
    onPress(element("auto-cancel", HTMLButtonElement), () => auto.cancel());
  }

  draw(): void {
    const text = this.auto.message;
    if (this.line.textContent !== text) this.line.textContent = text;
  }
}
