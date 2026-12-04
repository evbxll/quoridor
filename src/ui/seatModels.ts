import type { ModelState } from "../model/manager";
import type { Players } from "./controller";
import { HUMAN } from "./controller";
import { capitalized } from "./bots";

/** Whether the gallery offers a model at a board size. */
export type Offered = (id: string, size: number) => boolean;

/** The model a seat may keep on a board: the one it has if the gallery offers it there, else none (the main model). */
export const playableModel = (model: string | undefined, offered: Offered, size: number): string | undefined =>
  model !== undefined && offered(model, size) ? model : undefined;

/**
 * One sentence for every seat whose chosen network does not play the board, saying who plays it there instead (from
 * the seats as chosen and as played, `seatFor`), or null if none. A seat that named the board's main network itself
 * (a link writes its id) plays it, so it is not a fallback. `nameOf` names a model, `main` the board's main network.
 */
export function fallbackSentence(chosen: Players, played: Players, size: number, nameOf: (id: string) => string, mainId: string | null): string | null {
  const parts = (["p1", "p2"] as const).flatMap((side) => {
    const wanted = chosen[side];
    const seat = played[side];
    if (wanted === HUMAN || seat === HUMAN || wanted.engine !== "network") return [];
    const player = `player ${side === "p1" ? 1 : 2}`;
    const network = wanted.model === undefined || wanted.model === mainId ? "The network" : capitalized(nameOf(wanted.model));
    if (seat.engine === "heuristic") return [`${network} does not play ${size} × ${size}, so ${player} plays Normal`];
    if (wanted.model === undefined || wanted.model === mainId || seat.model !== undefined) return [];
    return [`${network} does not play ${size} × ${size}, so ${player} plays ${mainId === null ? "the main network" : nameOf(mainId)}`];
  });
  return parts.length === 0 ? null : `${parts.join("; ")}.`;
}

/** Changes who plays in the game on the board, then brings the loaded models in line with the seats. */
export function setSeatPlayers(controller: { setPlayers(players: Players): void }, players: Players, sync: () => void): void {
  controller.setPlayers(players);
  sync();
}

/** The part of the model manager the seats use. */
export interface ModelPort {
  ensure(id: string): Promise<void>;
  release(id: string): Promise<void>;
}

/**
 * Keeps the models the seats use loaded and no others. `sync` is told which gallery models the seats hold now:
 * a model newly held is loaded (`ensure`), one no seat holds any more is released, so the worker keeps the main
 * model and at most one session per seat. It also says, once per load, that a model became ready or failed.
 * It is idempotent, so the page calls it after every change.
 */
export class SeatModels {
  private readonly held = new Set<string>();
  /** The last status said aloud per held model, so each ready or failed is said once. */
  private readonly told = new Map<string, ModelState["status"]>();

  constructor(
    private readonly port: ModelPort,
    private readonly say: (id: string, state: ModelState) => void,
  ) {}

  sync(used: Iterable<string>, stateOf: (id: string) => ModelState): void {
    const wanted = new Set(used);
    for (const id of [...this.held]) {
      if (wanted.has(id)) continue;
      this.held.delete(id);
      this.told.delete(id);
      void this.port.release(id);
    }
    for (const id of wanted) {
      if (!this.held.has(id)) {
        this.held.add(id);
        void this.port.ensure(id);
      }
      const status = stateOf(id).status;
      if (status === this.told.get(id)) continue;
      this.told.set(id, status);
      if (status === "ready" || status === "failed" || status === "unavailable") this.say(id, stateOf(id));
    }
  }

  /** Tries a failed model again; if it fails again that is said again, since the status passes through downloading. */
  retry(id: string): void {
    void this.port.ensure(id);
  }
}
