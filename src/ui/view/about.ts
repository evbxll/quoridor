import type { ModelCard } from "../../model/card";
import type { ModelEnv } from "../../model/store";
import { architectureUrl, describeArchitecture, drawArchitecture, parametersText, parseArchitecture } from "../architecture";
import { element } from "../dom";
import { playsText } from "../modelInfo";

/** The aside for a network that is handed the shortest paths as input (the owner's words). */
export const ANSWER_KEY_ASIDE =
  "Yes, I know: handing the network shortest-path planes is a bit like giving it the answer key. If that feels like cheating, pick a network without them; it had to work out the paths on its own.";

/** Whether a network's inputs include the shortest paths or the distances to the goal, which the heuristic bots compute. */
export const hasPathPlanes = (planes: readonly string[]): boolean => planes.some((plane) => /distance|path/i.test(plane));

/** What sets a network apart, in two or three short sentences: its last layers, its inputs, and the boards it plays. */
export function networkLead(card: ModelCard): string {
  const layers =
    card.network.head === "conv"
      ? "Convolutional all the way to its outputs, so the same weights play every board size."
      : "Its last layers are fully connected and sized for one board, so it plays only the board it learned on.";
  const inputs = hasPathPlanes(card.planeNames) ? "It is handed the shortest paths as inputs." : "It sees only the walls and the pawns, and works out the paths itself.";
  return `${layers} ${inputs} ${playsText(card)}`;
}

const tag = <K extends keyof HTMLElementTagNameMap>(name: K, props: Partial<Record<"id" | "className" | "textContent", string>> = {}): HTMLElementTagNameMap[K] =>
  Object.assign(document.createElement(name), props);

/**
 * The "About the bots" card as tabs: "Heuristic search" (in the page), then one tab per published network, added as
 * each card is read, in the published order. A tab list with roving focus: Left and Right (and Home and End) move to
 * another tab and show it. A network's tab shows what sets it apart, its inputs, the drawing of its structure from its
 * `arch.json` and its parameter count; without that file it keeps its words.
 */
export class AboutTabs {
  private readonly list = element("about-tabs", HTMLElement);
  private readonly shown = new Set<string>();

  constructor(private readonly env: ModelEnv) {
    this.list.addEventListener("click", (event) => {
      const tab = (event.target as Element).closest<HTMLButtonElement>('[role="tab"]');
      if (tab !== null) this.select(tab);
    });
    this.list.addEventListener("keydown", (event) => {
      const tabs = this.tabs();
      const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
      if (at < 0) return;
      const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const next = tabs[(to + tabs.length) % tabs.length]!;
      this.select(next);
      next.focus();
    });
  }

  /** Adds a tab for each of `cards` (in the published order) that has none yet. */
  show(cards: readonly ModelCard[]): void {
    cards.forEach((card, i) => {
      if (this.shown.has(card.id)) return;
      this.shown.add(card.id);
      const n = this.shown.size;
      const tab = tag("button", { id: `about-tab-${n}`, textContent: card.displayName });
      tab.type = "button";
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", "false");
      tab.setAttribute("aria-controls", `about-panel-${n}`);
      tab.tabIndex = -1;
      const panel = this.panel(card, n);
      // After the heuristic tab and the networks before it in the published order.
      const before = this.tabs()[i + 1];
      if (before === undefined) this.list.append(tab);
      else before.before(tab);
      element("about", HTMLElement).append(panel);
    });
  }

  private tabs(): HTMLButtonElement[] {
    return [...this.list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  }

  private select(chosen: HTMLButtonElement): void {
    for (const tab of this.tabs()) {
      const on = tab === chosen;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      element(tab.getAttribute("aria-controls")!, HTMLElement).hidden = !on;
    }
  }

  private panel(card: ModelCard, n: number): HTMLElement {
    const panel = tag("div", { id: `about-panel-${n}`, className: "tab-panel" });
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", `about-tab-${n}`);
    panel.tabIndex = 0;
    panel.hidden = true;
    panel.append(tag("p", { textContent: networkLead(card) }));
    panel.append(tag("h3", { textContent: "Inputs" }));
    const inputs = tag("ul", { className: "planes" });
    inputs.append(...card.planeNames.map((name) => tag("li", { textContent: name })));
    panel.append(inputs);
    const drawing = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawing.classList.add("arch-diagram");
    drawing.setAttribute("role", "img");
    drawing.setAttribute("hidden", "");
    const size = tag("p", { className: "hint", textContent: `${parametersText(card.parameters)} numbers (parameters) in all.` });
    panel.append(drawing, size);
    if (hasPathPlanes(card.planeNames)) panel.append(tag("p", { className: "aside", textContent: ANSWER_KEY_ASIDE }));
    void this.drawStructure(card.id, drawing);
    return panel;
  }

  /** Draws the network's structure from its `arch.json`; without the file the tab keeps its words. */
  private async drawStructure(id: string, drawing: SVGSVGElement): Promise<void> {
    try {
      const response = await this.env.fetch(architectureUrl(this.env.base, id), { credentials: "omit", mode: "same-origin" });
      if (!response.ok) return;
      const arch = parseArchitecture(await response.json());
      drawArchitecture(drawing, arch);
      drawing.setAttribute("aria-label", describeArchitecture(arch).join(" "));
      drawing.removeAttribute("hidden");
    } catch {
      // The tab's words stand on their own.
    }
  }
}
