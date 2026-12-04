import { ANALYSIS_SIMULATIONS } from "../analysis";
import { MAX_AUTO_GAMES } from "../autoplay";
import { botOf } from "../bots";
import type { Controls, Usable } from "../controlRules";
import type { GameController } from "../controller";
import { element, setEnabled } from "../dom";
import { MAX_GAMES } from "../history";
import { OPENING_PLIES } from "../openings";
import { drawHelp } from "../tooltip";

/** The numbers the blurbs quote, as `{name}` in `data-help`, taken from what sets them so a blurb cannot drift from the page. */
const NUMBERS: Readonly<Record<string, number>> = {
  autoGames: MAX_AUTO_GAMES,
  openingMoves: OPENING_PLIES,
  fast: botOf("fast").simulations,
  strong: botOf("strong").simulations,
  analysis: ANALYSIS_SIMULATIONS,
  keptGames: MAX_GAMES,
};

/** A blurb with its `{name}` numbers filled in; an unknown name throws, so a typo fails the tests rather than showing braces. */
export function fillNumbers(text: string): string {
  return text.replace(/\{(\w+)\}/g, (_all, name: string) => {
    const value = NUMBERS[name];
    if (value === undefined) throw new Error(`No number named ${name} for a blurb`);
    return String(value);
  });
}

/** Gives every control marked `data-help` its blurb, numbers filled in; those with a state get theirs again from `drawControls`. */
export function attachHelp(root: ParentNode): void {
  for (const trigger of root.querySelectorAll<HTMLElement>("[data-help]")) {
    trigger.dataset["help"] = fillNumbers(trigger.dataset["help"] ?? "");
    drawHelp(trigger);
  }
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
  drawCheck("auto-swap", controls.alternateSides);
  drawCheck("auto-opening", controls.variedOpenings);
}
