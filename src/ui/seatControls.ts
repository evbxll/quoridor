import type { ModelCard } from "../model/card";
import type { ModelState } from "../model/manager";
import { botDescription, botLabel, botOf, botSummary, PRESETS, type PresetId, snapToPreset, withModel } from "./bots";
import { HUMAN, type Player, type Side } from "./controller";
import { playableModel } from "./seatModels";
import { choiceOf, ENGINE_GROUPS, seatAfterChoice } from "./seatChoice";
import { describeModelStatus, FIRST_USE_NOTE, MAIN_MODEL, type ModelOption, modelTitle } from "./modelInfo";
import { setHelp } from "./tooltip";

/** What the seat picker's blurb says while a person holds the seat. */
const HUMAN_HELP = "You move by hand on the board.";

/** What the seats know about the published models. */
export interface ModelsView {
  /** The entries of the Network select for the board; empty when there is only one network, and the select is then not shown. */
  readonly options: readonly ModelOption[];
  readonly card: (id: string) => ModelCard | null;
  readonly state: (id: string) => ModelState;
  /** Whether the gallery has the model and it plays this board size (a card not read yet cannot say no). */
  readonly offered: (id: string, size: number) => boolean;
}

/** What a seat's controls need to know about the page when they are drawn. */
export interface SeatContext {
  /** True when no network can play at this size, so the choices that need it are off. */
  readonly networkOff: boolean;
  readonly models: ModelsView;
}

/** Creates an element with the given properties and appends it to `parent`. */
function make<K extends keyof HTMLElementTagNameMap>(tag: K, parent: Element, props: Partial<Record<"id" | "className" | "textContent", string>> = {}): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  Object.assign(created, props);
  parent.append(created);
  return created;
}

function setText(target: HTMLElement, text: string): void {
  if (target.textContent !== text) target.textContent = text;
}

/**
 * The controls of one seat: one select of fixed choices, Human or a preset bot, a heuristic level (Beginner, Normal)
 * or a neural-network level (Strong, Max). Its blurb says what the current choice does. A network bot has a Network
 * select under it when more than one network is published. The page reads the seat with `player`. `onEdit` is called
 * after each change, with a sentence to announce; the page applies the change to the game at once.
 */
export class SeatControls {
  private human = true;
  private preset: PresetId = "strong";
  /** The gallery model a network bot searches with; undefined is the main model. A heuristic bot has none: choosing one clears it. */
  private model: string | undefined;
  private readonly choice: HTMLSelectElement;
  private readonly networkGroup: HTMLOptGroupElement;
  private readonly settings: HTMLElement;
  private readonly modelBox: HTMLElement;
  private readonly modelSelect: HTMLSelectElement;
  private readonly modelStatus: HTMLElement;
  private readonly modelProgress: HTMLProgressElement;
  private readonly modelRetry: HTMLButtonElement;

  constructor(
    private readonly side: Side,
    private readonly context: () => SeatContext,
    onEdit: (announcement: string) => void,
    onRetry: (model: string) => void,
  ) {
    const id = (name: string): string => `${name}-${side}`;
    this.choice = document.getElementById(id("player")) as HTMLSelectElement;
    this.settings = document.getElementById(id("bot"))!;
    make("option", this.choice, { textContent: "Human" }).value = HUMAN;
    const groups = ENGINE_GROUPS.map(({ engine, label }) => {
      const group = make("optgroup", this.choice);
      group.label = label;
      for (const preset of PRESETS.filter((candidate) => candidate.engine === engine)) make("option", group, { textContent: botLabel(preset) }).value = preset.id;
      return group;
    });
    this.networkGroup = groups[ENGINE_GROUPS.findIndex((group) => group.engine === "network")]!;

    this.modelBox = make("div", this.settings, { className: "model-box" });
    this.modelBox.hidden = true;
    const modelField = make("label", this.modelBox, { className: "field", textContent: "Network" });
    this.modelSelect = make("select", modelField, { id: id("model") });
    const statusRow = make("div", this.modelBox, { className: "model-status-row" });
    this.modelStatus = make("p", statusRow, { id: id("model-status"), className: "seat-hint model-status" });
    const actions = make("div", statusRow, { className: "model-actions" });
    this.modelProgress = make("progress", actions, { className: "model-progress" });
    this.modelProgress.setAttribute("aria-label", `Player ${side === "p1" ? 1 : 2} network download`);
    this.modelRetry = make("button", actions, { className: "model-retry", textContent: "Retry download" });
    this.modelRetry.type = "button";
    this.modelSelect.setAttribute("aria-describedby", this.modelStatus.id);

    this.choice.addEventListener("change", () => {
      const next = seatAfterChoice({ human: this.human, bot: botOf(this.preset), model: this.model }, this.choice.value);
      if (next !== null) this.hold(next.human ? HUMAN : withModel(next.bot, next.model));
      this.draw();
      onEdit(this.describe());
    });
    this.modelSelect.addEventListener("change", () => {
      this.model = this.modelSelect.value === MAIN_MODEL ? undefined : this.modelSelect.value;
      this.draw();
      onEdit(this.describe());
    });
    this.modelRetry.addEventListener("click", () => {
      if (this.model !== undefined) onRetry(this.model);
    });
  }

  /** Who the next game seats here. */
  get player(): Player {
    return this.human ? HUMAN : withModel(botOf(this.preset), this.model);
  }

  /** Who a game on a board of `size` seats here: the same preset, with its model only if it plays that board. */
  playerFor(size: number): Player {
    return this.human ? HUMAN : withModel(botOf(this.preset), playableModel(this.model, this.context().models.offered, size));
  }

  /** Shows `player`, as the nearest preset if its settings are not one. A heuristic bot or a person clears the network model, as choosing one does. */
  set(player: Player): void {
    this.hold(player);
    this.draw();
  }

  private hold(player: Player): void {
    this.human = player === HUMAN;
    this.model = player === HUMAN ? undefined : player.model;
    if (player !== HUMAN) this.preset = snapToPreset(player).id;
  }

  /** What the seat holds, in words, for an announcement. */
  describe(): string {
    return `Player ${this.side === "p1" ? 1 : 2}: ${this.player === HUMAN ? "a person" : `${botLabel(this.player)}, ${botSummary(this.player)}`}.`;
  }

  /** Brings the controls in line with the seat and the page: the choices that need the network, the blurb and the Network select. */
  draw(): void {
    const { networkOff, models } = this.context();
    const player = this.player;
    for (const option of this.choice.options) option.disabled = option.parentElement === this.networkGroup && networkOff;
    this.networkGroup.label = networkOff ? "Neural network (not available)" : "Neural network";
    const chosen = choiceOf(player);
    if (this.choice.value !== chosen) this.choice.value = chosen;
    setHelp(this.choice, player === HUMAN ? HUMAN_HELP : `${botDescription(player)}.`);
    this.settings.hidden = player === HUMAN;
    this.drawModel(player !== HUMAN && player.engine === "network", models);
  }

  /** The Network select and the notes under it; shown for a network bot when there is a network to choose. */
  private drawModel(network: boolean, models: ModelsView): void {
    const show = network && models.options.length > 0;
    this.modelBox.hidden = !show;
    if (!show) return;
    syncOptions(this.modelSelect, models.options);
    const value = this.model ?? MAIN_MODEL;
    if (this.modelSelect.value !== value) this.modelSelect.value = value;
    const state = this.model === undefined ? null : models.state(this.model);
    const status = this.model === undefined || state === null ? null : describeModelStatus(modelTitle(models.card(this.model)), state);
    // One line for both the download note and the model's state, so the row is the same height whichever it says; the progress bar and Retry keep their room when not shown.
    setText(this.modelStatus, status?.text ?? FIRST_USE_NOTE);
    this.modelProgress.style.visibility = status?.downloading ? "visible" : "hidden";
    if (status?.percent != null) {
      this.modelProgress.max = 100;
      this.modelProgress.value = status.percent;
    } else this.modelProgress.removeAttribute("value");
    const failed = state?.status === "failed";
    if (!failed && document.activeElement === this.modelRetry) this.modelSelect.focus();
    this.modelRetry.style.visibility = failed ? "visible" : "hidden";
    this.modelRetry.disabled = !failed;
  }
}

/** Brings a select's options in line with `options`: in place when the values are the same, so an open list and focus stay. */
function syncOptions(select: HTMLSelectElement, options: readonly ModelOption[]): void {
  const same = select.options.length === options.length && options.every((option, i) => select.options[i]!.value === option.value);
  if (!same) {
    select.replaceChildren(
      ...options.map((option) => {
        const created = document.createElement("option");
        created.value = option.value;
        return created;
      }),
    );
  }
  options.forEach((option, i) => {
    const target = select.options[i]!;
    setText(target, option.label);
    target.disabled = option.disabled;
  });
}
