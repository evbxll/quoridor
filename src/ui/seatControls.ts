import { botDescription, botLabel, botOf, botSummary, PRESETS, withModel } from "./bots";
import { HUMAN, type Player, type Side } from "./controller";
import { MAIN_MODEL, type NetworkChoice } from "./modelInfo";
import { playableModel } from "./seatModels";
import { choiceOf, HEURISTIC_CHOICES, networkChoice, playerAfterChoice, type Strength, strengthOf, withStrength } from "./seatChoice";
import { drawHelp, setHelp } from "./tooltip";

/** What the seat picker's blurb says while a person holds the seat. */
const HUMAN_HELP = "You move by hand on the board.";

/** What a seat's controls need to know about the page when they are drawn. */
export interface SeatContext {
  /** The network entries of the picker for the board on the page (`networkChoices`). */
  readonly networks: readonly NetworkChoice[];
  /** Whether the gallery offers a model at a board size, for the seat the next game gets. */
  readonly offered: (id: string, size: number) => boolean;
}

function setText(target: HTMLElement, text: string): void {
  if (target.textContent !== text) target.textContent = text;
}

/**
 * The controls of one seat, both always on the page. The picker says who plays: Human, a heuristic level (Beginner,
 * Normal) or one of the published networks, by name; a network that cannot play the board is listed but cannot be
 * picked. The Strength control (Fast or Strong) sets how hard a network searches; it is greyed out for anyone else.
 * Each has a blurb: the picker's says what the current choice does. The page reads the seat with `player`; `onEdit`
 * is called after each change with a sentence to announce, and the page applies the change to the game at once.
 */
export class SeatControls {
  private seat: Player = HUMAN;
  private readonly choice: HTMLSelectElement;
  private readonly networkGroup: HTMLOptGroupElement;
  private readonly strength: HTMLElement;

  constructor(
    private readonly side: Side,
    private readonly context: () => SeatContext,
    onEdit: (announcement: string) => void,
  ) {
    const id = (name: string): string => `${name}-${side}`;
    this.choice = document.getElementById(id("player")) as HTMLSelectElement;
    this.strength = document.getElementById(id("strength"))!;
    const option = (parent: HTMLElement, value: string, label: string): void => {
      const created = document.createElement("option");
      created.value = value;
      created.textContent = label;
      parent.append(created);
    };
    option(this.choice, HUMAN, "Human");
    const heuristic = document.createElement("optgroup");
    heuristic.label = "Heuristic";
    for (const preset of PRESETS.filter((candidate) => HEURISTIC_CHOICES.includes(candidate.id))) option(heuristic, preset.id, preset.label);
    this.networkGroup = document.createElement("optgroup");
    this.networkGroup.label = "Neural network";
    this.choice.append(heuristic, this.networkGroup);

    this.choice.addEventListener("change", () => {
      const next = playerAfterChoice(this.seat, this.choice.value);
      if (next !== null) this.seat = next;
      this.draw();
      onEdit(this.describe());
    });
    this.strength.addEventListener("change", (event) => {
      if (this.seat === HUMAN || this.seat.engine !== "network") return;
      this.seat = withStrength(this.seat, (event.target as HTMLInputElement).value as Strength);
      this.draw();
      onEdit(this.describe());
    });
  }

  /** Who the next game seats here. */
  get player(): Player {
    return this.seat;
  }

  /** Who a game on a board of `size` seats here: the same player, with its model only if it plays that board (else the board's main network). */
  playerFor(size: number): Player {
    return this.seat === HUMAN ? HUMAN : withModel(this.seat, playableModel(this.seat.model, this.context().offered, size));
  }

  /** Shows `player`; a bot whose settings are not a level the seat offers shows as the nearest one. */
  set(player: Player): void {
    this.seat = player === HUMAN ? HUMAN : player.engine === "network" ? withStrength(player, strengthOf(player)) : botOf(choiceOf(player) as "beginner" | "normal");
    this.draw();
  }

  /** What the seat holds, in words, for an announcement. */
  describe(): string {
    return `Player ${this.side === "p1" ? 1 : 2}: ${this.seat === HUMAN ? "a person" : `${botLabel(this.seat)}, ${botSummary(this.seat)}`}.`;
  }

  /** Brings the controls in line with the seat and the page: the network entries, the blurbs and the Strength control. */
  draw(): void {
    const { networks } = this.context();
    const seat = this.seat;
    syncNetworks(this.networkGroup, networks);
    this.networkGroup.label = networks.length === 0 ? "Neural network (not available)" : "Neural network";
    const chosen = choiceOf(seat);
    // A network the board does not list (a seat set before the index was read) shows as the main network meanwhile.
    const shown = [...this.choice.options].some((entry) => entry.value === chosen) ? chosen : networkChoice(MAIN_MODEL);
    if (this.choice.value !== shown) this.choice.value = shown;
    const network = seat !== HUMAN && seat.engine === "network";
    const entry = networks.find((candidate) => networkChoice(candidate.value) === chosen);
    const what = seat === HUMAN ? HUMAN_HELP : network ? `${entry?.label ?? "Neural network"}: ${botDescription(seat).toLowerCase()}.` : `${botDescription(seat)}.`;
    const unavailable = networks.filter((candidate) => candidate.reason !== null).map((candidate) => `${candidate.label}: ${candidate.reason}.`);
    setHelp(this.choice, [what, ...unavailable].join(" "));
    const strength = network ? strengthOf(seat) : null;
    for (const radio of this.strength.querySelectorAll("input")) {
      radio.disabled = !network;
      radio.checked = radio.value === (strength ?? "fast");
    }
    drawHelp(this.strength, network ? "" : "Only for a network player");
  }
}

/** Brings the network entries in line with `networks`: in place when the values are the same, so an open list and focus stay. A network that cannot play the board is listed, disabled, with its reason. */
function syncNetworks(group: HTMLOptGroupElement, networks: readonly NetworkChoice[]): void {
  const values = networks.map((network) => networkChoice(network.value));
  const options = group.querySelectorAll("option");
  const same = options.length === values.length && values.every((value, i) => options[i]!.value === value);
  if (!same) {
    group.replaceChildren(
      ...values.map((value) => {
        const created = document.createElement("option");
        created.value = value;
        return created;
      }),
    );
  }
  networks.forEach((network, i) => {
    const target = group.querySelectorAll("option")[i]!;
    setText(target, network.reason === null ? network.label : `${network.label} (${network.reason})`);
    target.disabled = network.reason !== null;
  });
}
