import { botOf, withModel } from "./bots";
import { HUMAN, type Players, type Side, type Speed, SPEEDS } from "./controller";
import type { StorageLike } from "./history";
import { type Strength, strengthOf, STRENGTHS, withStrength } from "./seatChoice";
import { type Offered, playableModel } from "./seatModels";

/**
 * Every choice the viewer makes on the page that outlives a game, each kept apart from the others. The theme is the
 * one more (`theme.ts`); it is never touched by anything else on the page.
 */
export interface Settings {
  readonly speed: Speed;
  readonly autoPlay: boolean;
  readonly alternateSides: boolean;
  readonly variedOpenings: boolean;
  /** The View menu's two choices. */
  readonly showEvaluation: boolean;
  readonly analysis: boolean;
  /** The board size of the next game. */
  readonly size: number;
  /** Who the viewer seated: what the seat pickers show, kept as chosen also while a board they cannot play on is on the page (`seatFor`). */
  readonly seats: Players;
  /** Each seat's Strength, kept while the seat is a person or a heuristic bot, for when it is a network again. */
  readonly strengths: Readonly<Record<Side, Strength>>;
}

/**
 * What the viewer can do to a setting. Nothing else the page does changes one: new games, links and games opened from
 * the Games card, auto-play's games, downloads and the theme all leave every setting as it was.
 */
export type Change =
  | { readonly kind: "speed"; readonly speed: Speed }
  | { readonly kind: "autoPlay" | "alternateSides" | "variedOpenings" | "showEvaluation" | "analysis"; readonly on: boolean }
  | { readonly kind: "size"; readonly size: number }
  | { readonly kind: "seat"; readonly side: Side; readonly seat: Players[Side] }
  | { readonly kind: "strength"; readonly side: Side; readonly strength: Strength }
  | { readonly kind: "swapSides" };

/** The settings a change touches, so only their stored keys are written. */
export function touched(change: Change): readonly (keyof Settings)[] {
  switch (change.kind) {
    case "seat":
      return ["seats"];
    case "strength":
      return ["strengths", "seats"];
    case "swapSides":
      return ["seats", "strengths"];
    case "speed":
      return ["speed"];
    default:
      return [change.kind];
  }
}

/**
 * The settings after a change. Each setting changes only through its own control: the board size by choosing a size,
 * a seat by choosing for that seat, its Strength by the seat's Strength control (which also sets the budget of a
 * network seat), and Swap sides swaps the two seats with their strengths.
 */
export function settingsAfter(settings: Settings, change: Change): Settings {
  switch (change.kind) {
    case "speed":
      return { ...settings, speed: change.speed };
    case "autoPlay":
    case "alternateSides":
    case "variedOpenings":
    case "showEvaluation":
    case "analysis":
      return { ...settings, [change.kind]: change.on };
    case "size":
      return { ...settings, size: change.size };
    case "seat":
      return { ...settings, seats: { ...settings.seats, [change.side]: change.seat } };
    case "strength": {
      const seat = settings.seats[change.side];
      const seats = seat !== HUMAN && seat.engine === "network" ? { ...settings.seats, [change.side]: withStrength(seat, change.strength) } : settings.seats;
      return { ...settings, seats, strengths: { ...settings.strengths, [change.side]: change.strength } };
    }
    case "swapSides":
      return { ...settings, seats: { p1: settings.seats.p2, p2: settings.seats.p1 }, strengths: { p1: settings.strengths.p2, p2: settings.strengths.p1 } };
  }
}

/**
 * The seats and strengths the pickers show: the saved ones, or while a game opened from a link or the Games card, or
 * one of auto-play's alternated games, is on the board, that game's own players (`game`). Showing them saves nothing.
 */
export function shownSeats(settings: Settings, game: Players | null): Pick<Settings, "seats" | "strengths"> {
  if (game === null) return settings;
  const strength = (side: Side): Strength => {
    const seat = game[side];
    return seat !== HUMAN && seat.engine === "network" ? strengthOf(seat) : settings.strengths[side];
  };
  return { seats: game, strengths: { p1: strength("p1"), p2: strength("p2") } };
}

/**
 * The settings after the viewer changes a seat, its Strength or Swap sides while the pickers show `shown`: what the
 * viewer sees becomes the saved seats, then the change applies, so the save is never a mix of shown and hidden seats.
 */
export function settingsAfterSeatEdit(settings: Settings, shown: Pick<Settings, "seats" | "strengths">, change: Change): Settings {
  return settingsAfter({ ...settings, seats: shown.seats, strengths: shown.strengths }, change);
}

/** Where networks play on a board: the main network if one is published for it, and the other models it offers. */
export interface NetworksAt {
  readonly any: boolean;
  readonly offered: Offered;
}

/**
 * Who plays a seat on a board of `size`, from the viewer's choice: the choice itself, or for a network that cannot
 * play the board, the board's main network, or Normal where no network plays it. The choice is kept, so a board it
 * can play brings it back.
 */
export function seatFor(chosen: Players[Side], size: number, networks: NetworksAt): Players[Side] {
  if (chosen === HUMAN || chosen.engine !== "network") return chosen;
  if (!networks.any) return botOf("normal");
  return withModel(chosen, playableModel(chosen.model, networks.offered, size));
}

const PREFERENCES_KEY = "quoridor.preferences.v1";

/** The preferences kept under one key (speed, auto-play and its two choices, Best moves, the seats' strengths); the evaluation choice and the setup keep their own keys. */
type Preferences = Pick<Settings, "speed" | "autoPlay" | "alternateSides" | "variedOpenings" | "analysis" | "strengths">;

export const DEFAULT_PREFERENCES: Preferences = { speed: "normal", autoPlay: true, alternateSides: true, variedOpenings: true, analysis: false, strengths: { p1: "fast", p2: "fast" } };

/** The kept preferences, each one that is missing or not well formed at its default. Storage can be blocked. */
export function readPreferences(storage: StorageLike | null): Preferences {
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(PREFERENCES_KEY) ?? "{}");
    if (typeof parsed === "object" && parsed !== null) raw = parsed as Record<string, unknown>;
  } catch {
    // Kept preferences that cannot be read are the defaults.
  }
  const flag = (key: "autoPlay" | "alternateSides" | "variedOpenings" | "analysis"): boolean => (typeof raw[key] === "boolean" ? (raw[key] as boolean) : DEFAULT_PREFERENCES[key]);
  const speed = typeof raw["speed"] === "string" && raw["speed"] in SPEEDS ? (raw["speed"] as Speed) : DEFAULT_PREFERENCES.speed;
  const kept = (typeof raw["strengths"] === "object" && raw["strengths"] !== null ? raw["strengths"] : {}) as Record<string, unknown>;
  const strength = (side: Side): Strength => (STRENGTHS.find((value) => value === kept[side]) ?? DEFAULT_PREFERENCES.strengths[side]);
  return { speed, autoPlay: flag("autoPlay"), alternateSides: flag("alternateSides"), variedOpenings: flag("variedOpenings"), analysis: flag("analysis"), strengths: { p1: strength("p1"), p2: strength("p2") } };
}

export function savePreferences(storage: StorageLike | null, settings: Settings): void {
  const { speed, autoPlay, alternateSides, variedOpenings, analysis, strengths } = settings;
  try {
    storage?.setItem(PREFERENCES_KEY, JSON.stringify({ speed, autoPlay, alternateSides, variedOpenings, analysis, strengths }));
  } catch {
    // The preferences then last for this visit only.
  }
}
