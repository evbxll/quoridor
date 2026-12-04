import type { ModelCard } from "../model/card";
import data from "./bots.json";

/** The evaluators a bot can search with. */
export type EngineKind = "heuristic" | "network";

/** What a bot asks of the engine: which evaluator, how many simulations a move, and whether its choice among the searched moves varies. */
export interface Bot {
  readonly engine: EngineKind;
  readonly simulations: number;
  /** False plays the most visited move; true samples among the searched moves by visits (temperature 1). */
  readonly vary: boolean;
  /**
   * The gallery model a network bot searches with. Absent means the main model (the index's `bots` for the board),
   * and the search request then names no model. A heuristic bot has none.
   */
  readonly model?: string;
}

export type PresetId = "beginner" | "normal" | "strong" | "max";

export interface Preset extends Bot {
  readonly id: PresetId;
  readonly label: string;
}

/** Measured per move: simulations, median ms. */
type Points = readonly (readonly [number, number])[];
type PerEngine<T> = Readonly<Record<EngineKind, T>>;

interface BotsData {
  readonly presets: readonly Preset[];
  readonly steps: PerEngine<readonly number[]>;
  readonly caps: PerEngine<{ readonly default: number; readonly bySize: Readonly<Record<string, number>> }>;
  readonly times: {
    readonly device: string;
    readonly network: {
      /** The make the times belong to, as `timeKeyOf` names it ("conv-128x8"); any network of that make is as fast. */
      readonly architecture: string;
      readonly bySize: Readonly<Record<string, Points>>;
      /** Sizes not measured: times scaled from the measured ones (13 x 13 is a rough extrapolation from the 9 and 11 entries), always shown as estimates. */
      readonly estimatedBySize: Readonly<Record<string, Points>>;
    };
    readonly heuristic: { readonly msAt100: Readonly<Record<string, number>> };
  };
}

const DATA = data as unknown as BotsData;

export const PRESETS: readonly Preset[] = DATA.presets;
/** Where the time estimates were measured, in words ("a fast desktop"). */
export const MEASURED_ON = DATA.times.device;
/** The make of network whose times `bots.json` holds ("conv-128x8"); the page shows no measured time for another make. */
export const MEASURED_ARCHITECTURE = DATA.times.network.architecture;

/** The temperature a bot's searches ask for: 1 samples among the searched moves, 0 plays the most visited. */
export const temperatureOf = (bot: Bot): number => (bot.vary ? 1 : 0);

/**
 * How much of the top move's visits a move needs to be sampled, for a varied network bot. A short network search
 * spreads its few visits almost evenly once the values are close, and sampling that plays moves the search did not favour.
 */
export const NETWORK_VARY_MIN_VISIT_SHARE = 0.5;

/** The share of the top move's visits a move needs to be sampled: only a varied network bot sets one (a heuristic bot varies over all searched moves, which is what makes Beginner weak). */
export const minVisitShareOf = (bot: Bot): number => (bot.vary && bot.engine === "network" ? NETWORK_VARY_MIN_VISIT_SHARE : 0);

export function preset(id: PresetId): Preset {
  return PRESETS.find((candidate) => candidate.id === id)!;
}

/** Whether two bots have the same engine, budget and move choice, whichever model they use. */
const sameSettings = (a: Bot, b: Bot): boolean => a.engine === b.engine && a.simulations === b.simulations && a.vary === b.vary;

/** Whether two bots are the same bot: the same settings and the same model (absent: the main model). */
export const sameBot = (a: Bot, b: Bot): boolean => sameSettings(a, b) && (a.model ?? null) === (b.model ?? null);

/**
 * The preset the bot matches, or null: the bot is then Custom. A bot matches a preset when engine, simulations
 * and vary are all equal. The model is chosen apart from the level (the Network select), so it is not compared:
 * a preset keeps its name with any model.
 */
export function presetOf(bot: Bot): Preset | null {
  return PRESETS.find((candidate) => sameSettings(candidate, bot)) ?? null;
}

/** The engine in two words for a name: "heuristic" or "neural net". */
export const engineName = (engine: EngineKind): string => (engine === "network" ? "neural net" : "heuristic");

/**
 * The bot's name wherever the page shows one, with its engine so that it reads at a glance: "Normal (heuristic)",
 * "Strong (neural net)", "Custom (neural net)". The level is its preset's, or Custom when it matches none.
 */
export const botLabel = (bot: Bot): string => `${presetOf(bot)?.label ?? "Custom"} (${engineName(bot.engine)})`;

const modelLabels = new Map<string, string>();

/** Remembers how a model is called in words (from its card), for the summaries and blurbs that name it. */
export function setModelLabel(id: string, label: string): void {
  modelLabels.set(id, label);
}

/** A model's name in words: its label if the page has one. A model whose card the page has not read is "the chosen network": an id is never shown or said. */
export const modelName = (id: string): string => modelLabels.get(id) ?? "the chosen network";

/** A name at the start of a sentence. */
export const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The bot's settings in words, after its name: "32 searches a move, varied"; a gallery model is named, the main model is not. */
export function botSummary(bot: Bot): string {
  const model = bot.engine === "network" && bot.model !== undefined ? `, ${modelName(bot.model)}` : "";
  return `${bot.simulations} searches a move${bot.vary ? ", varied" : ""}${model}`;
}

/** The bot with `model` set (absent for the main model); a heuristic bot takes none. */
export function withModel(bot: Bot, model: string | undefined): Bot {
  const { model: _old, ...rest } = bot;
  return bot.engine === "network" && model !== undefined ? { ...rest, model } : rest;
}

/** The settings a preset sets. */
export function botOf(id: PresetId): Bot {
  const { engine, simulations, vary } = preset(id);
  return { engine, simulations, vary };
}

/** The largest number of simulations offered for an engine on a board size. */
export const capFor = (engine: EngineKind, size: number): number => DATA.caps[engine].bySize[size] ?? DATA.caps[engine].default;

/** The simulation counts offered for an engine on a board size, smallest first, up to the cap. */
export const stepsFor = (engine: EngineKind, size: number): readonly number[] => DATA.steps[engine].filter((step) => step <= capFor(engine, size));

/** The offered step closest to `simulations` (the lower one on a tie). */
export function nearestStep(engine: EngineKind, size: number, simulations: number): number {
  const steps = stepsFor(engine, size);
  return steps.reduce((best, step) => (Math.abs(step - simulations) < Math.abs(best - simulations) ? step : best), steps[0]!);
}

/** The bot with its simulations moved to the nearest step its engine offers on this size. */
export function fitTo(bot: Bot, size: number): Bot {
  const simulations = nearestStep(bot.engine, size, bot.simulations);
  return simulations === bot.simulations ? bot : { ...bot, simulations };
}

/** How sure a time is: measured at exactly this budget, or interpolated or derived. */
export type EstimateKind = "measured" | "estimate";

/** A time on the measured desktop: the median, and how sure it is. */
export interface Estimate {
  readonly ms: number;
  readonly kind: EstimateKind;
}

/**
 * What a move takes on the measured desktop, or null if unmeasured.
 * The network is looked up in the measured table: exact at a measured budget, linear between measured
 * budgets and from zero below the first, none above the last. `timeKey` is the make of the network that would play
 * (`timeKeyOf`), if known; a different make than the table's is unmeasured. A size with only scaled times is always an estimate. The heuristic's time is derived from Normal's, in
 * proportion to simulations, so it is always an estimate.
 */
export function estimateMs(bot: Bot, size: number, timeKey: string | null = null): Estimate | null {
  if (bot.engine === "heuristic") {
    const at100 = DATA.times.heuristic.msAt100[size];
    return at100 === undefined ? null : { ms: (at100 * bot.simulations) / 100, kind: "estimate" };
  }
  if (timeKey !== null && timeKey !== MEASURED_ARCHITECTURE) return null;
  const measured = DATA.times.network.bySize[size];
  const points = measured ?? DATA.times.network.estimatedBySize[size];
  if (points === undefined) return null;
  const exact: EstimateKind = measured === undefined ? "estimate" : "measured";
  let before: readonly [number, number] = [0, 0];
  for (const point of points) {
    if (bot.simulations === point[0]) return { ms: point[1], kind: exact };
    if (bot.simulations < point[0]) {
      const along = (bot.simulations - before[0]) / (point[0] - before[0]);
      return { ms: before[1] + (point[1] - before[1]) * along, kind: "estimate" };
    }
    before = point;
  }
  return null;
}

/** A time for people: "50 ms", "0.6 s", "14 s". */
export function formatMs(ms: number): string {
  if (ms < 100) return `${Math.max(1, Math.round(ms))} ms`;
  const seconds = ms / 1000;
  return seconds < 10 ? `${seconds.toFixed(1)} s` : `${Math.round(seconds)} s`;
}

/** The time beside a bot's simulations: "0.2 s/move", with "~" before a time that is not measured at this budget, or "unmeasured". */
export function shortEstimate(bot: Bot, size: number, timeKey: string | null = null): string {
  const found = estimateMs(bot, size, timeKey);
  if (found === null) return "unmeasured";
  return `${found.kind === "measured" ? "" : "~"}${formatMs(found.ms)}/move`;
}

/** The same time in a sentence, for its tooltip: "About 0.2 s a move on a fast desktop; weaker devices are slower." A time that is not measured at this budget says "Roughly". */
export function describeEstimate(bot: Bot, size: number, timeKey: string | null = null): string {
  const found = estimateMs(bot, size, timeKey);
  if (found === null) return `Time a move: unmeasured on ${size} × ${size}.`;
  return `${found.kind === "measured" ? "About" : "Roughly"} ${formatMs(found.ms)} a move on ${MEASURED_ON}; weaker devices are slower.`;
}

/**
 * The key of the times that apply to a network with this card: its make (head, width, depth), like "conv-128x8",
 * whatever its weights or id. A make the table does not hold reads "unmeasured".
 */
export const timeKeyOf = (card: ModelCard): string => `${card.network.head}-${card.network.channels}x${card.network.blocks}`;

/**
 * The time key for a seat: null for a heuristic bot, else the make of the network that would play. That network is
 * the seat's own model if it holds one, else the main model (`mainId`, null before it is ready). A model whose card
 * is not read yet is keyed by the seat's model id, which matches no make (unmeasured), and by null for the main
 * model, which then uses the table.
 */
export function timeKeyFor(bot: Bot, seatModel: string | undefined, mainId: string | null, card: (id: string) => ModelCard | null): string | null {
  if (bot.engine !== "network") return null;
  const id = seatModel ?? mainId;
  const read = id === null ? null : card(id);
  return read !== null ? timeKeyOf(read) : (seatModel ?? null);
}
