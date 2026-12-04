import { recordHash } from "./address";
import { element, onPress, setEnabled } from "./dom";
import { drawHelp } from "./tooltip";
import { OpenConfirm } from "./confirmOpen";
import { modelName } from "./bots";
import { type GameHistory, type GameRecord, resultText, seatNames } from "./history";

/** How long "Clear history" waits for its second press, in milliseconds. */
const ARMED_MS = 5000;

/** How many games the card lists until "Show all" is pressed: the latest ones. */
export const LATEST = 10;

/** The games the card lists, newest first: the latest `LATEST`, or all of them once "Show all" is pressed. */
export const shownGames = <T>(games: readonly T[], showAll: boolean): T[] => {
  const newest = [...games].reverse();
  return showAll ? newest : newest.slice(0, LATEST);
};

/**
 * A cell of a game's row. `label` names it in a narrow card, where the row is a block of lines and the column
 * headers are not shown; a wide card hides the label and shows the headers. Roles are explicit for the same reason.
 */
const cell = (tag: "td" | "th", text: string, label: string): HTMLTableCellElement => {
  const node = document.createElement(tag);
  node.setAttribute("role", tag === "th" ? "rowheader" : "cell");
  if (tag === "th") node.scope = "row";
  const tagged = document.createElement("span");
  tagged.className = "label";
  tagged.textContent = label;
  node.append(tagged, text);
  return node;
};

/** What decides a redraw: the games and the names the models have now (they arrive from their cards after the first draw). */
export function drawSignature(games: readonly GameRecord[]): string {
  const modelIds = new Set(games.flatMap((game) => [game.p1, game.p2].flatMap((seat) => (seat.kind === "bot" && seat.model !== undefined ? [seat.model] : []))));
  return `${games.length}|${games[games.length - 1]?.id ?? 0}|${[...modelIds].map(modelName).join(",")}`;
}

/** A row's Open link: its address names both players, so a game opened in a new tab has the same players as one opened here. */
export const openLink = (game: GameRecord): { href: string; label: string } => ({
  href: recordHash(game),
  label: `Open game ${game.id}, on a ${game.size} by ${game.size} board`,
});

/** Why a game is listed but not counted, in words after the result. */
const notes = (game: GameRecord): string => (game.seatChanged ? " (players changed)" : "");

const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** The "Games" card: the tally per player, then the latest games finished, newest first, with all of them a button away; until a game is finished, a line that says so. Built with text nodes only. */
export class GamesCard {
  private readonly card = element("games", HTMLElement);
  private readonly tally = element("games-tally", HTMLUListElement);
  private readonly body = element("games-rows", HTMLTableSectionElement);
  private readonly more = element("games-more", HTMLButtonElement);
  private readonly empty = element("games-empty", HTMLElement);
  private showAll = false;
  private readonly clearButton = element("games-clear", HTMLButtonElement);
  private drawn = "";
  private armed = false;
  private disarm: ReturnType<typeof setTimeout> | null = null;
  private readonly ask = element("games-ask", HTMLElement);
  private readonly askText = element("games-ask-text", HTMLElement);
  private readonly yes = element("games-yes", HTMLButtonElement);
  private readonly no = element("games-no", HTMLButtonElement);
  private readonly confirm: OpenConfirm;

  /** `cleared` puts the keyboard somewhere that still exists, after the history was cleared or a game was opened. `inProgress` says whether opening a game would replace one being played. */
  constructor(
    private readonly history: GameHistory,
    private readonly announce: (text: string) => void,
    private readonly cleared: () => void,
    inProgress: () => boolean,
    private readonly opener: (game: GameRecord) => void,
  ) {
    this.confirm = new OpenConfirm(inProgress, (id) => this.open(id), () => this.drawAsk());
    this.card.addEventListener("click", (event) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[data-game]") : null;
      if (link === null || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (this.confirm.request(Number(link.dataset["game"])) === "asking") {
        this.announce(`Replace the current game with game ${link.dataset["game"]}? Press Yes, open, or Cancel.`);
        this.yes.focus();
      }
    });
    this.yes.addEventListener("click", () => this.confirm.confirm());
    this.no.addEventListener("click", () => this.dismiss());
    this.ask.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.dismiss();
    });
    this.ask.addEventListener("focusout", (event) => {
      if (!(event.relatedTarget instanceof Node && this.ask.contains(event.relatedTarget))) this.confirm.cancel();
    });
    onPress(this.more, () => {
      this.showAll = !this.showAll;
      this.draw();
    });
    this.clearButton.addEventListener("click", () => this.press());
    this.clearButton.addEventListener("blur", () => this.setArmed(false));
  }

  /** Redraws if the games changed. Safe to call after every change to the page. */
  draw(): void {
    const games = this.history.games;
    this.empty.hidden = games.length > 0;
    const signature = `${drawSignature(games)}|${this.showAll}`;
    if (signature === this.drawn) return;
    this.drawn = signature;
    this.tally.replaceChildren(
      ...this.history.tallies().map((t) => {
        const item = document.createElement("li");
        item.textContent = `${t.name}: ${t.wins} won, ${t.losses} lost, ${t.draws} drawn (score ${percent(t.score)})`;
        return item;
      }),
    );
    this.body.replaceChildren(
      ...shownGames(games, this.showAll).map((game) => {
        const names = seatNames(game);
        const row = document.createElement("tr");
        row.setAttribute("role", "row");
        const link = document.createElement("a");
        const target = openLink(game);
        link.href = target.href;
        link.dataset["game"] = String(game.id);
        link.textContent = "Open";
        link.setAttribute("aria-label", target.label);
        const open = document.createElement("td");
        open.className = "open";
        open.setAttribute("role", "cell");
        open.append(link);
        row.append(
          cell("th", String(game.id), "Game "),
          cell("td", names.p1, "Player 1: "),
          cell("td", names.p2, "Player 2: "),
          cell("td", resultText(game.winner, game.reason) + notes(game), "Result: "),
          cell("td", String(game.moves.split(".").length), "Moves: "),
          open,
        );
        return row;
      }),
    );
    // Always there, greyed out while every game is listed anyway.
    setEnabled(this.more, games.length > LATEST);
    drawHelp(this.more, games.length > LATEST ? "" : `${LATEST} games or fewer: all are listed`);
    this.more.setAttribute("aria-expanded", String(this.showAll));
    this.more.textContent = this.showAll ? `Show the latest ${LATEST} only` : games.length > LATEST ? `Show all ${games.length} games` : "Show all games";
  }

  /** Hands the game to the page to put on the board, and lets the keyboard go to the page. */
  private open(id: number): void {
    const game = this.history.games.find((candidate) => candidate.id === id);
    if (game === undefined) return;
    this.cleared();
    this.opener(game);
  }

  /** Cancel or Escape: the question goes and the keyboard returns to the Open link it came from. */
  private dismiss(): void {
    const state = this.confirm.state;
    this.confirm.cancel();
    if (state.phase === "confirming") this.card.querySelector<HTMLAnchorElement>(`a[data-game="${state.id}"]`)?.focus();
  }

  private drawAsk(): void {
    const state = this.confirm.state;
    // The line keeps its room when no question is up, so nothing around it moves.
    this.ask.classList.toggle("off", state.phase !== "confirming");
    this.askText.textContent = state.phase === "confirming" ? `Replace the current game with game ${state.id}?` : "";
  }

  private press(): void {
    if (!this.armed) {
      this.setArmed(true);
      this.announce("Press Clear history again to delete the list of games.");
      return;
    }
    this.setArmed(false);
    this.history.clear();
    this.draw();
    this.announce("History cleared.");
    this.cleared();
  }

  private setArmed(on: boolean): void {
    this.armed = on;
    if (this.disarm !== null) clearTimeout(this.disarm);
    this.disarm = on ? setTimeout(() => this.setArmed(false), ARMED_MS) : null;
    this.clearButton.textContent = on ? "Confirm clear" : "Clear history";
    this.clearButton.classList.toggle("armed", on);
  }
}
