import { botOf, snapToPreset, withModel } from "./bots";
import { HUMAN, isOfferedSize, type Player, type Players, type Side } from "./controller";

const SIDES = ["p1", "p2"] as const;
/** A person's seat in the address. */
const PERSON = "p";
const ENGINE_CODES = { heuristic: "h", network: "n" } as const;
/** A bot's seat: engine, simulations, "v" if its moves vary, then "~" and a gallery model's id (the ids `index.json` allows). */
const BOT_CODE = /^([hn])([0-9]{1,6})v?(?:~([A-Za-z0-9._-]{1,80}))?$/;

/**
 * A seat as the address writes it: "p" for a person; a bot as its engine ("h" heuristic, "n" neural network), its
 * simulations (a network's strength: 32 Fast, 200 Strong), "v" if its moves vary, and "~" and the id of the model a
 * network plays with: "h5v", "n200~some-model". A network on the board's main model is written with `mainId`, the main
 * model's id, so a link names the network as well as its strength once the page knows it.
 */
export function seatCode(player: Player, mainId: string | null = null): string {
  if (player === HUMAN) return PERSON;
  const model = player.engine === "network" ? (player.model ?? mainId) : null;
  return `${ENGINE_CODES[player.engine]}${player.simulations}${player.vary ? "v" : ""}${model === null ? "" : `~${model}`}`;
}

/**
 * Reads a seat code, or null if it is not one. A bot is read as the nearest preset of its engine (`snapToPreset`):
 * links written before the seats held presets only may name other settings ("h37" is Normal), and its "v" is the
 * preset's own. A heuristic bot with a model is not a seat. Whether the gallery has the model is for the page to
 * check, once it knows the gallery.
 */
export function parseSeat(code: string): Player | null {
  if (code === PERSON) return HUMAN;
  const found = BOT_CODE.exec(code);
  if (found === null) return null;
  const [, letter, simulations, model] = found;
  const engine = letter === ENGINE_CODES.network ? "network" : "heuristic";
  if (engine === "heuristic" && model !== undefined) return null;
  const { id } = snapToPreset({ engine, simulations: Number(simulations), vary: false });
  return withModel(botOf(id), model);
}

/** The page's address: the game's (`#n=9&m=e2.e8`) with both seats after the board size, `#n=9&p1=p&p2=n32~some-model&m=e2.e8`; `mainId` as in `seatCode`. */
export function addressOf(gameHash: string, players: Players, mainId: string | null = null): string {
  const [size = "", ...rest] = gameHash.replace(/^#/, "").split("&");
  return `#${[size, `p1=${seatCode(players.p1, mainId)}`, `p2=${seatCode(players.p2, mainId)}`, ...rest].join("&")}`;
}

/** The seats an address names: those it names well, and the sides whose seat it names badly (or twice), which are left out. */
export interface LinkSeats {
  readonly seats: Partial<Record<Side, Player>>;
  readonly unreadable: readonly Side[];
}

/** The seats in an address, or null for an address that names none (an older link, or one opened from the Games card). */
export function seatsOf(hash: string): LinkSeats | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (!params.has("p1") && !params.has("p2")) return null;
  const seats: Partial<Record<Side, Player>> = {};
  const unreadable: Side[] = [];
  for (const side of SIDES) {
    const codes = params.getAll(side);
    const player = codes.length === 1 ? parseSeat(codes[0]!) : null;
    if (player === null) unreadable.push(side);
    else seats[side] = player;
  }
  return { seats, unreadable };
}

/** What a first visit with no link and no kept setup opens with: two bots, Normal against Strong. Where there is no network, Strong gives way to Normal. It is never kept as a choice. */
export const FIRST_VISIT_PLAYERS: Players = { p1: botOf("normal"), p2: botOf("fast") };

/** A setup the page keeps between visits: the board size and the seats. */
export interface Setup {
  readonly size: number;
  readonly players: Players;
}

/** A setup as it is kept: the address's own words without the moves, `n=9&p1=p&p2=n32`. */
export const setupText = (setup: Setup): string => addressOf(`#n=${setup.size}`, setup.players).slice(1);

/** Reads a kept setup, or null if it is not one the page offers; a seat it cannot read takes `fallback`'s. */
export function readSetup(text: string | null, fallback: Players): Setup | null {
  if (text === null) return null;
  const sizeText = new URLSearchParams(text).get("n") ?? "";
  const size = /^[0-9]{1,2}$/.test(sizeText) ? Number(sizeText) : 0;
  if (!isOfferedSize(size)) return null;
  const linked = seatsOf(text);
  if (linked === null) return null;
  return { size, players: { p1: linked.seats.p1 ?? fallback.p1, p2: linked.seats.p2 ?? fallback.p2 } };
}

/** The person takes the first move: a lone person seated second, against a bot, is moved to the first seat. */
export const personFirst = (players: Players): Players => (players.p1 !== HUMAN && players.p2 === HUMAN ? { p1: HUMAN, p2: players.p1 } : players);

/**
 * The seats a link sets, with `defaults`' seat for each it could not read. On a position with no moves yet the person
 * takes the first move (`personFirst`); a game in progress keeps its seats as the link has them.
 */
export function seatsForLink(linked: LinkSeats, defaults: Players, moves: number): Players {
  const players = { p1: linked.seats.p1 ?? defaults.p1, p2: linked.seats.p2 ?? defaults.p2 };
  return moves === 0 ? personFirst(players) : players;
}

/** Whether the address bar already shows the game and seats on the page, so a change of address needs no opening. */
export const isOwnAddress = (hash: string, gameHash: string, players: Players, mainId: string | null = null): boolean => hash === addressOf(gameHash, players, mainId);

/** The kept setup after the person sets one seat. Only the person's own changes reach it: never a link, never a seat the page swapped in itself. */
export const keptAfterSeat = (kept: Setup, side: Side, player: Player): Setup => ({ size: kept.size, players: { ...kept.players, [side]: player } });

/** The kept setup after the person swaps the sides. */
export const keptAfterSwap = (kept: Setup): Setup => ({ size: kept.size, players: { p1: kept.players.p2, p2: kept.players.p1 } });
