import type { ModelState } from "../../model/manager";
import { element, setEnabled } from "../dom";
import { describeNetwork } from "../networkText";
import { drawHelp, setHelp } from "../tooltip";

/** A network other than the board's main one that a seat plays with, by name. */
export interface SeatNetwork {
  readonly name: string;
  readonly state: ModelState;
}

/** How far from usable a state is: the chip shows the worst of the networks in use, so it never says ready while one is not. */
const RANK: Readonly<Record<ModelState["status"], number>> = { ready: 0, idle: 1, unavailable: 1, checking: 2, downloading: 3, failed: 4 };

/** The least ready of the board's main network and the seats' own; the main network's on a tie. */
export const leastReady = (main: ModelState, seats: readonly SeatNetwork[]): ModelState =>
  seats.reduce((least, seat) => (RANK[seat.state.status] > RANK[least.status] ? seat.state : least), main);

/**
 * Draws where the networks in use stand: the chip in the top bar (the least ready of the board's main network and the
 * seats' own) and its popover, one line each, with the download progress and the retry button.
 */
export function drawNetwork(state: ModelState, size: number, seats: readonly SeatNetwork[], mainName: string): void {
  const networkProgress = element("network-progress", HTMLProgressElement);
  const networkRetry = element("network-retry", HTMLButtonElement);
  const worst = leastReady(state, seats);
  const { chip, tone } = describeNetwork(worst, size);
  // With several networks in use each line names its own; alone, the main one is just "the network".
  const mainLine = describeNetwork(state, size).line;
  const lines = [seats.length === 0 ? mainLine : mainLine.replace(/^Network:/, `${mainName}:`), ...seats.map((seat) => `${seat.name}: ${describeNetwork(seat.state, size).short}.`)].join(" ");
  const text = element("network-text", HTMLElement);
  if (text.textContent !== lines) text.textContent = lines;
  // The popover's words are also the chip's blurb, so resting the pointer on it explains it without a click.
  setHelp(element("network-summary", HTMLElement), `${lines} ${element("isolation", HTMLElement).textContent ?? ""}`.trim());
  element("network-chip", HTMLElement).textContent = `Network: ${chip}`;
  element("network-dot", HTMLElement).dataset["tone"] = tone;
  if (worst.status === "downloading") {
    networkProgress.hidden = false;
    if (worst.total === null) networkProgress.removeAttribute("value");
    else {
      networkProgress.max = worst.total;
      networkProgress.value = worst.loaded;
    }
  } else networkProgress.hidden = true;
  const failed = state.status === "failed" || seats.some((seat) => seat.state.status === "failed");
  // Always in the popover, greyed out while nothing failed.
  setEnabled(networkRetry, failed);
  drawHelp(networkRetry, failed ? "" : "Nothing to retry");
}
