import type { ModelState } from "../../model/manager";
import { element } from "../dom";
import { describeNetwork } from "../networkText";
import { setHelp } from "../tooltip";

/** Draws where the network stands: the chip in the top bar and its popover, with the download progress and the retry button, shown also when a seat's own network failed (`seatFailed`). */
export function drawNetwork(state: ModelState, size: number, seatFailed: boolean): void {
  const networkProgress = element("network-progress", HTMLProgressElement);
  const networkRetry = element("network-retry", HTMLButtonElement);
  const { line, chip, tone } = describeNetwork(state, size);
  const text = element("network-text", HTMLElement);
  if (text.textContent !== line) text.textContent = line;
  // The popover's words are also the chip's blurb, so resting the pointer on it explains it without a click.
  setHelp(element("network-summary", HTMLElement), `${line} ${element("isolation", HTMLElement).textContent ?? ""}`.trim());
  element("network-chip", HTMLElement).textContent = `Network: ${chip}`;
  element("network-dot", HTMLElement).dataset["tone"] = tone;
  if (state.status === "downloading") {
    networkProgress.hidden = false;
    if (state.total === null) networkProgress.removeAttribute("value");
    else {
      networkProgress.max = state.total;
      networkProgress.value = state.loaded;
    }
  } else networkProgress.hidden = true;
  const failed = state.status === "failed" || seatFailed;
  if (!failed && document.activeElement === networkRetry) element("network-summary", HTMLElement).focus();
  networkRetry.hidden = !failed;
}
