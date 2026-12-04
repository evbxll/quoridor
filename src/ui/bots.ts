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

export type PresetId = "beginner" | "normal" | "fast" | "strong";

export interface Preset extends Bot {
  readonly id: PresetId;
  readonly label: string;
}

type PerEngine<T> = Readonly<Record<EngineKind, T>>;

interface BotsData {
  readonly presets: readonly Preset[];
  readonly caps: PerEngine<{ readonly default: number; readonly bySize: Readonly<Record<string, number>> }>;
}

const DATA = data as unknown as BotsData;

export const PRESETS: readonly Preset[] = DATA.presets;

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


const modelLabels = new Map<string, string>();
/** The model a network bot that names none plays with (the board's main model), or null before the index is read. */
let mainModel: string | null = null;
/** What a network is called before the page has read its card. */
export const NETWORK_NAME = "Neural network";

/** Remembers how a model is called in words (from its card), for the summaries and blurbs that name it. */
export function setModelLabel(id: string, label: string): void {
  modelLabels.set(id, label);
}

/** Remembers which model plays for a network bot that names none, so that bot is called by that model's name too. */
export function setMainModel(id: string | null): void {
  mainModel = id;
}

/** A model's name in words: its label if the page has one, else "Neural network"; an id is never shown or said. */
export const modelName = (id: string): string => modelLabels.get(id) ?? NETWORK_NAME;

/** The name of the network a bot that names none plays with. */
export const mainModelName = (): string => (mainModel === null ? NETWORK_NAME : modelName(mainModel));

/**
 * The one name of a bot, used everywhere the page shows one (seat summaries, status line, games, blurbs): a heuristic
 * bot by its level ("Beginner", "Normal"), a network bot by its model and strength ("Convolutional (Fast)"). A bot
 * whose settings match no preset (an old record) is named by the nearest one.
 */
export function botLabel(bot: Bot): string {
  const level = snapToPreset(bot).label;
  if (bot.engine === "heuristic") return level;
  const id = bot.model ?? mainModel;
  return `${id === null ? NETWORK_NAME : modelName(id)} (${level})`;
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

/** The most simulations a search makes for an engine on a board size, whatever a bot asks for. */
export const capFor = (engine: EngineKind, size: number): number => DATA.caps[engine].bySize[size] ?? DATA.caps[engine].default;

/**
 * The preset a bot is closest to, among those of its engine: the nearest in simulations by ratio (a heuristic bot
 * of 37 is Normal, as 100/37 < 37/5), the smaller on a tie. Vary moves is not compared; the preset brings its own. The seats
 * hold presets only, so a link or a kept setup with other settings (from before) is read as this preset.
 */
export function snapToPreset(bot: Bot): Preset {
  const distance = (preset: Preset): number => Math.abs(Math.log(preset.simulations / Math.max(1, bot.simulations)));
  const own = PRESETS.filter((preset) => preset.engine === bot.engine).sort((a, b) => a.simulations - b.simulations);
  return own.reduce((best, preset) => (distance(preset) < distance(best) ? preset : best), own[0]!);
}

/** What a bot does, in one short line for the seat picker's blurb: "Searches 100 positions a move by shortest paths"; the network names itself before it. */
export function botDescription(bot: Bot): string {
  const how = bot.engine === "network" ? "" : " by shortest paths";
  return `Searches ${bot.simulations} positions a move${how}${bot.vary ? ", picking loosely" : ""}`;
}
