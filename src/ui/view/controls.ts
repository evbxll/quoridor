import type { Controls, Usable } from "../controlRules";
import type { GameController } from "../controller";
import { element, setEnabled } from "../dom";

/** Sets a tooltip, or takes it away when `text` is empty. A control's title is also its accessible description. */
function setTitle(target: HTMLElement, text: string): void {
  if (text === "") target.removeAttribute("title");
  else if (target.title !== text) target.title = text;
}

/** Greys a button out with the reason as its tooltip; it stays in the tab order, so pressing it does not drop keyboard focus. */
function drawButton(id: string, state: Usable): void {
  const button = element(id, HTMLButtonElement);
  setEnabled(button, state.enabled);
  setTitle(button, state.reason);
}

/** Turns a checkbox or radio off with the reason as its tooltip, on the box and on its label; while it is on, the tooltip is the label's `data-help`, if any. */
function drawInput(input: HTMLInputElement, state: Usable): void {
  input.disabled = !state.enabled;
  const label = input.closest("label");
  const tip = state.reason || (label?.dataset["help"] ?? "");
  setTitle(input, tip);
  if (label !== null) setTitle(label, tip);
}

/** Draws the game controls and the View menu's choices from their states: which are enabled, why not, and what Start says. */
export function drawControls(controls: Controls, controller: GameController): void {
  const sizeSelect = element("size", HTMLSelectElement);
  const newButton = element("new", HTMLButtonElement);
  const toggleButton = element("toggle", HTMLButtonElement);
  element("how-to-move", HTMLElement).hidden = !controls.howToMove;
  drawInput(element("show-eval", HTMLInputElement), controls.showEvaluation);
  drawInput(element("analysis-toggle", HTMLInputElement), controls.analysis);
  // The board size waits for New game; the button says so while it differs from the game on the board.
  const pending = Number(sizeSelect.value) !== controller.size;
  newButton.classList.toggle("pending", pending);
  newButton.title = pending ? "The board size you chose starts when you press New game" : "";
  toggleButton.classList.toggle("blocked", !controls.start.enabled);
  if (toggleButton.textContent !== controls.start.label) toggleButton.textContent = controls.start.label;
  drawButton("toggle", controls.start);
  drawButton("step", controls.step);
  drawButton("undo", controls.undo);
  drawButton("retry", controls.retry);
  drawButton("auto-cancel", controls.cancel);
  for (const radio of element("speed", HTMLElement).querySelectorAll("input")) drawInput(radio, controls.speed);
  drawInput(element("auto-on", HTMLInputElement), controls.autoPlay);
  drawInput(element("auto-swap", HTMLInputElement), controls.autoOptions);
  drawInput(element("auto-opening", HTMLInputElement), controls.autoOptions);
}
