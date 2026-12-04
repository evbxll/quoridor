import { HUMAN, type Players, type Side, type Speed, SPEEDS } from "./controller";
import type { StorageLike } from "./history";
import { type Offered, playableModel } from "./seatModels";
import { botOf, withModel } from "./bots";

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
  /** Who the viewer seated: kept as chosen, also while a board they cannot play on is on the page (`seatFor`). */
  readonly seats: Players;
}

/** What the viewer (or the page) can do that might touch a setting. */
export type Change =
  | { readonly kind: "speed"; readonly speed: Speed }
  | { readonly kind: "autoPlay" | "alternateSides" | "variedOpenings" | "showEvaluation" | "analysis"; readonly on: boolean }
  | { readonly kind: "size"; readonly size: number }
  | { readonly kind: "seat"; readonly side: Side; readonly seat: Players[Side] }
  | { readonly kind: "swapSides" }
  /** New game, opening a link or a recorded game, auto-play's next game, a network finishing its download, the theme. */
  | { readonly kind: "newGame" | "openGame" | "nextAutoGame" | "modelReady" | "theme" };

/**
 * The settings after a change. Each setting changes only through its own control: the board size by choosing a size,
 * a seat by choosing for that seat (or Swap sides, which swaps the two). Everything else the page does, new games,
 * links, auto-play's games, downloads, leaves every setting as it was; where a game needs other players (a link's,
 * auto-play's alternated sides, a network that cannot play the board), that is the game's, not the viewer's choice.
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
    case "swapSides":
      return { ...settings, seats: { p1: settings.seats.p2, p2: settings.seats.p1 } };
    default:
      return settings;
  }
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

/** The preferences kept under one key (speed, auto-play and its two choices, Best moves); the evaluation choice and the setup keep their own keys. */
type Preferences = Pick<Settings, "speed" | "autoPlay" | "alternateSides" | "variedOpenings" | "analysis">;

export const DEFAULT_PREFERENCES: Preferences = { speed: "normal", autoPlay: true, alternateSides: true, variedOpenings: true, analysis: false };

/** The kept preferences, each one that is missing or not well formed at its default. Storage can be blocked. */
export function readPreferences(storage: StorageLike | null): Preferences {
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(PREFERENCES_KEY) ?? "{}");
    if (typeof parsed === "object" && parsed !== null) raw = parsed as Record<string, unknown>;
  } catch {
    // Kept preferences that cannot be read are the defaults.
  }
  const flag = (key: keyof Preferences): boolean => (typeof raw[key] === "boolean" ? (raw[key] as boolean) : (DEFAULT_PREFERENCES[key] as boolean));
  const speed = typeof raw["speed"] === "string" && raw["speed"] in SPEEDS ? (raw["speed"] as Speed) : DEFAULT_PREFERENCES.speed;
  return { speed, autoPlay: flag("autoPlay"), alternateSides: flag("alternateSides"), variedOpenings: flag("variedOpenings"), analysis: flag("analysis") };
}

export function savePreferences(storage: StorageLike | null, settings: Settings): void {
  const { speed, autoPlay, alternateSides, variedOpenings, analysis } = settings;
  try {
    storage?.setItem(PREFERENCES_KEY, JSON.stringify({ speed, autoPlay, alternateSides, variedOpenings, analysis }));
  } catch {
    // The preferences then last for this visit only.
  }
}
