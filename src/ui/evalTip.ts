import { botLabel, sameBot } from "./bots";
import { type OpinionSource, type Player, type Side, HUMAN } from "./controller";

const NUMBER: Readonly<Record<Side, number>> = { p1: 1, p2: 2 };

/** What a bot's marker beside the eval bar says. */
export interface MarkerInput {
  readonly side: Side;
  /** Who holds the seat now. */
  readonly seat: Player;
  /** Player 1's share in whole percent from the bot's last search, or null before it has searched. */
  readonly p1Percent: number | null;
  /** The move that search chose (from 1) and the bot that made it, who may have left the seat since; null when there is no reading. */
  readonly source: OpinionSource | null;
  /** The position on the board is an earlier one, so the reading is the latest up to it. */
  readonly viewingPast: boolean;
}

/**
 * The blurb for a bot's marker. The marker's number is the bot's own value from
 * the root of its last search, which looked at the position before the move it
 * then played, so it is one ply older than the position the bar reads. It names
 * the bot that made the reading, and says so when the seat has changed hands since.
 */
export function markerBlurb(input: MarkerInput): string {
  const { side, seat, p1Percent, source, viewingPast } = input;
  const who = `Player ${NUMBER[side]}`;
  if (p1Percent === null || source === null) return seat === HUMAN ? `${who} is a person: no estimate.` : `${who} has not moved yet.`;
  const own = side === "p1" ? p1Percent : 100 - p1Percent;
  const when = viewingPast ? "the latest estimate up to this position" : "its latest estimate";
  const estimate = `${botLabel(source.bot)} gave ${who} ${own}% to win before move ${source.move} (${when}).`;
  if (seat !== HUMAN && sameBot(seat, source.bot)) return estimate;
  return `${estimate} ${who} is now ${seat === HUMAN ? "a person" : botLabel(seat)}.`;
}

/** What the eval bar itself says. */
export interface BarInput {
  /** Player 1's share in whole percent; null when there is nothing to show. */
  readonly percent: number | null;
  /** The percentage is an earlier position's, kept while this one is read. */
  readonly stale: boolean;
  /** The network is not ready, so no reading is coming. */
  readonly unavailable: boolean;
  /** The reading failed. */
  readonly failed: boolean;
  /** Moves played before the position the bar reads (0 is the start). */
  readonly ply: number;
  /** The network that reads the position, by name. */
  readonly network: string;
}

/** The position the bar reads, in words: "the start", "move 14". */
const positionName = (ply: number): string => (ply === 0 ? "the start" : `move ${ply}`);

/** The blurb for the eval bar and its percentages, short and plain: by which network, at which move, each side's chance. */
export function barBlurb(input: BarInput): string {
  const { percent, stale, unavailable, failed, ply, network } = input;
  const where = positionName(ply);
  if (unavailable) return "No estimate: the network is not ready.";
  if (percent === null) return failed ? `No estimate for ${where}: the search failed.` : `Reading ${where}…`;
  const numbers = `Player 1 ${percent}%, Player 2 ${100 - percent}%`;
  if (stale) return `${numbers} before ${where}. ${failed ? `Could not read ${where}.` : `Reading ${where}…`}`;
  return `${network} at ${where}: ${numbers}.`;
}
