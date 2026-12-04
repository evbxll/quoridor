import type { ModelCard } from "../../model/card";
import type { ModelEnv } from "../../model/store";
import { architectureUrl, describeArchitecture, drawArchitecture, parametersText, parseArchitecture } from "../architecture";
import { NETWORK_NAME, PRESETS } from "../bots";
import { element } from "../dom";

/** The aside for a network that is handed the shortest paths as input (the owner's words). */
export const ANSWER_KEY_ASIDE =
  "Yes, I know: handing the network shortest-path planes is a bit like giving it the answer key. If that feels like cheating, pick a network without them; it had to work out the paths on its own.";

/** What a network tab says while the network's card could not be read. */
export const CARD_FAILED = "Couldn't load this network's details.";

/** Whether a network's inputs include the shortest paths or the distances to the goal, which the heuristic bots compute. */
export const hasPathPlanes = (planes: readonly string[]): boolean => planes.some((plane) => /distance|path/i.test(plane));

/** What sets a network apart, in two plain sentences: how it is built, and what it is given. */
export function networkLead(card: ModelCard): string {
  const board = `${card.trainedSize} × ${card.trainedSize}`;
  const inputs = hasPathPlanes(card.planeNames) ? "is given each player's shortest path as input" : "sees only the board, with no path inputs";
  return card.network.head === "conv"
    ? `Scores every wall with one small filter slid across the board, so the same network plays every board size. It ${inputs}.`
    : `The classic AlphaZero design: a dense layer with separate weights for every move. It plays ${board} only and ${inputs}.`;
}

/** The Heuristic tab's table, one row per level, from the presets: its name, what it plays with, and its positions a move. */
export function levelRows(): [level: string, engine: string, positions: string][] {
  return PRESETS.map((preset): [string, string, string] => [preset.label, preset.engine === "network" ? "Network" : "Shortest paths", `${preset.simulations}${preset.vary ? ", picks loosely" : ""}`]);
}

const tag = <K extends keyof HTMLElementTagNameMap>(name: K, props: Partial<Record<"id" | "className" | "textContent", string>> = {}): HTMLElementTagNameMap[K] =>
  Object.assign(document.createElement(name), props);

/** Where a network's tab stands: waiting for its card, filled from it, or showing that it could not be read. */
type TabState = "waiting" | "filled" | "failed";

/**
 * The "About the bots" card as tabs: "Heuristic" (in the page), then one tab per published network, all there as soon
 * as the index is read and named "Neural network" until the network's card is read. A tab list with roving focus:
 * Left and Right (and Home and End) move to another tab and show it, without scrolling the page. A network's tab
 * shows what sets it apart, its inputs, the drawing of its structure from its `arch.json` and its parameter count;
 * a card that could not be read says so, with Retry. Every panel has the same fixed height (the stylesheet), so
 * choosing a tab moves nothing.
 */
export class AboutTabs {
  private readonly list = element("about-tabs", HTMLElement);
  private readonly tabs = new Map<string, { readonly tab: HTMLButtonElement; readonly panel: HTMLElement; state: TabState }>();

  constructor(
    private readonly env: ModelEnv,
    private readonly retry: (id: string) => void,
  ) {
    element("about-levels", HTMLTableSectionElement).replaceChildren(
      ...levelRows().map(([level, engine, positions]) => {
        const row = tag("tr");
        row.append(tag("th", { textContent: level }), tag("td", { textContent: engine }), tag("td", { textContent: positions }));
        row.firstElementChild!.setAttribute("scope", "row");
        return row;
      }),
    );
    this.list.addEventListener("click", (event) => {
      const tab = (event.target as Element).closest<HTMLButtonElement>('[role="tab"]');
      if (tab !== null) this.select(tab);
    });
    this.list.addEventListener("keydown", (event) => {
      const tabs = this.allTabs();
      const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
      if (at < 0) return;
      const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const next = tabs[(to + tabs.length) % tabs.length]!;
      this.select(next);
      next.focus({ preventScroll: true });
    });
  }

  /** Brings the tabs in line with the published networks (`ids`, in order) and what is known of each. */
  sync(ids: readonly string[], card: (id: string) => ModelCard | null, failed: (id: string) => boolean): void {
    for (const id of ids) {
      const entry = this.tabs.get(id) ?? this.add(id);
      const read = card(id);
      if (read !== null && entry.state !== "filled") {
        entry.state = "filled";
        entry.tab.textContent = read.displayName;
        this.fill(entry.panel, read);
      } else if (read === null && failed(id) && entry.state !== "failed") {
        entry.state = "failed";
        const again = tag("button", { textContent: "Retry" });
        again.type = "button";
        again.addEventListener("click", () => {
          entry.state = "waiting";
          entry.panel.replaceChildren(tag("p", { className: "hint", textContent: "Loading…" }));
          this.retry(id);
        });
        entry.panel.replaceChildren(tag("p", { textContent: CARD_FAILED }), again);
      }
    }
  }

  private add(id: string): { tab: HTMLButtonElement; panel: HTMLElement; state: TabState } {
    const n = this.tabs.size + 1;
    const tab = tag("button", { id: `about-tab-${n}`, textContent: NETWORK_NAME });
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", "false");
    tab.setAttribute("aria-controls", `about-panel-${n}`);
    tab.tabIndex = -1;
    const panel = tag("div", { id: `about-panel-${n}`, className: "tab-panel" });
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panel.tabIndex = 0;
    panel.hidden = true;
    panel.append(tag("p", { className: "hint", textContent: "Loading…" }));
    this.list.append(tab);
    element("about", HTMLElement).append(panel);
    const entry = { tab, panel, state: "waiting" as TabState };
    this.tabs.set(id, entry);
    return entry;
  }

  private allTabs(): HTMLButtonElement[] {
    return [...this.list.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  }

  private select(chosen: HTMLButtonElement): void {
    for (const tab of this.allTabs()) {
      const on = tab === chosen;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      element(tab.getAttribute("aria-controls")!, HTMLElement).hidden = !on;
    }
  }

  private fill(panel: HTMLElement, card: ModelCard): void {
    const inputs = tag("ul", { className: "planes" });
    inputs.append(...card.planeNames.map((name) => tag("li", { textContent: name })));
    const drawing = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    drawing.classList.add("arch-diagram");
    drawing.setAttribute("role", "img");
    drawing.setAttribute("hidden", "");
    panel.replaceChildren(tag("p", { textContent: networkLead(card) }), tag("h3", { textContent: "Inputs" }), inputs, drawing, tag("p", { className: "hint", textContent: `${parametersText(card.parameters)} parameters.` }));
    if (hasPathPlanes(card.planeNames)) panel.append(tag("p", { className: "aside", textContent: ANSWER_KEY_ASIDE }));
    void this.drawStructure(card.id, drawing);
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
