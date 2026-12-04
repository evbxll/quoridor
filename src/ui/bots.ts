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

/** What a bot does, in one short line for the seat picker's blurb: "Searches 100 positions a move by shortest-path distances". */
export function botDescription(bot: Bot): string {
  const how = bot.engine === "network" ? `The neural network, searching ${bot.simulations} positions a move` : `Searches ${bot.simulations} positions a move by shortest-path distances`;
  return `${how}${bot.vary ? ", with varied picks" : ""}`;
}
