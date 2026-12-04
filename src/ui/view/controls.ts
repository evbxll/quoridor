import type { Controls, Usable } from "../controlRules";
import type { GameController } from "../controller";
import { element, setEnabled } from "../dom";
import { setHelp } from "../tooltip";

/** The element a blurb describes: a label's own control, or the trigger itself. */
const describedBy = (trigger: HTMLElement): HTMLElement => (trigger instanceof HTMLLabelElement ? (trigger.querySelector<HTMLElement>("input, select") ?? trigger) : trigger);

/** The blurb of a control marked `data-help`: what it does, then `extra`, then why it cannot be used now, if it cannot. */
function drawHelp(trigger: HTMLElement, reason = "", extra = ""): void {
  const parts = [trigger.dataset["help"] ?? "", extra, reason === "" ? "" : `${reason}.`];
  setHelp(trigger, parts.filter((part) => part !== "").join(" "), describedBy(trigger));
}

/** Gives every control marked `data-help` its blurb; those with a state get theirs again from `drawControls`. */
export function attachHelp(root: ParentNode): void {
  for (const trigger of root.querySelectorAll<HTMLElement>("[data-help]")) drawHelp(trigger);
}

/** Greys a button out, with the reason in its blurb; it stays in the tab order, so pressing it does not drop keyboard focus. */
function drawButton(id: string, state: Usable): void {
  const button = element(id, HTMLButtonElement);
  setEnabled(button, state.enabled);
  drawHelp(button, state.reason);
}

/** Turns a checkbox off, with the reason in its label's blurb. */
function drawCheck(id: string, state: Usable): void {
  const input = element(id, HTMLInputElement);
  input.disabled = !state.enabled;
  drawHelp(input.closest("label")!, state.reason);
}

/** Draws the game controls and the View menu's choices from their states: which are enabled, why not, and what Start says. */
export function drawControls(controls: Controls, controller: GameController): void {
  const sizeSelect = element("size", HTMLSelectElement);
  const newButton = element("new", HTMLButtonElement);
  const toggleButton = element("toggle", HTMLButtonElement);
  element("how-to-move", HTMLElement).hidden = !controls.howToMove;
  drawCheck("show-eval", controls.showEvaluation);
  drawCheck("analysis-toggle", controls.analysis);
  // The board size waits for New game; the button says so while it differs from the game on the board.
  const pending = Number(sizeSelect.value) !== controller.size;
  newButton.classList.toggle("pending", pending);
  drawHelp(newButton, "", pending ? "The board size you chose starts when you press it." : "");
  toggleButton.classList.toggle("blocked", !controls.start.enabled);
  if (toggleButton.textContent !== controls.start.label) toggleButton.textContent = controls.start.label;
  drawButton("toggle", controls.start);
  drawButton("step", controls.step);
  drawButton("undo", controls.undo);
  drawButton("retry", controls.retry);
  drawButton("auto-cancel", controls.cancel);
  const speed = element("speed", HTMLElement);
  for (const radio of speed.querySelectorAll("input")) radio.disabled = !controls.speed.enabled;
  drawHelp(speed, controls.speed.reason);
  drawCheck("auto-on", controls.autoPlay);
  drawCheck("auto-swap", controls.autoOptions);
  drawCheck("auto-opening", controls.autoOptions);
}
