import { HUMAN, type Players } from "./controller";

/** What the page knows about the game and its own state that decides which controls can be used. */
export interface ControlInputs {
  readonly players: Players;
  /** A network is published (or not yet known not to be). */
  readonly networkPublished: boolean;
  /** The viewer left the View menu's "Evaluation bar" on. */
  readonly showEvaluation: boolean;
  /** The game on the board has ended. */
  readonly gameOver: boolean;
  /** Two bots are playing on by themselves. */
  readonly running: boolean;
  /** The game on the board has at least one move. */
  readonly started: boolean;
  /** Step would play a move now (`GameController.canStep`). */
  readonly canStep: boolean;
  /** A person has a move to take back (`GameController.canUndo`). */
  readonly canUndo: boolean;
  /** The bot could not move, so Retry has something to ask again. */
  readonly failed: boolean;
  /** The auto-play box is ticked. */
  readonly autoEnabled: boolean;
  /** Auto-play is counting down to the next game. */
  readonly countdown: boolean;
}

/** Whether a control can be used now, and if not, why, in a few words for its tooltip ("" when it can). */
export interface Usable {
  readonly enabled: boolean;
  readonly reason: string;
}

/**
 * The state of every game control. The controls are always on the page; one that cannot be used is greyed out
 * with its reason, so nothing appears, disappears or moves when the seats or the game change.
 */
export interface Controls {
  /** The evaluation bar beside the board. */
  readonly evalBar: boolean;
  /** Start, Pause and Resume, with what the button says. */
  readonly start: Usable & { readonly label: string };
  readonly step: Usable;
  readonly speed: Usable;
  readonly undo: Usable;
  readonly retry: Usable;
  /** The auto-play box. */
  readonly autoPlay: Usable;
  /** Alternate sides, which acts between auto-played games. */
  readonly alternateSides: Usable;
  /** Varied openings, for every fresh game of two bots. */
  readonly variedOpenings: Usable;
  /** Cancel the next game of auto-play. */
  readonly cancel: Usable;
  /** The View menu's "Evaluation bar" choice, a setting of its own whoever plays. */
  readonly showEvaluation: Usable;
  /** The View menu's "Best moves" choice. */
  readonly analysis: Usable;
}

const TWO_BOTS = "Only when two bots play";
const NEEDS_NETWORK = "Needs the network";

/** A control that can be used when `enabled`, else not, for `reason`. */
const usable = (enabled: boolean, reason: string): Usable => ({ enabled, reason: enabled ? "" : reason });

/** Derives every game control's state from the seats and the page state, so the rules live in one place. */
export function controlStates(state: ControlInputs): Controls {
  const person = state.players.p1 === HUMAN || state.players.p2 === HUMAN;
  const startReason = person ? TWO_BOTS : state.countdown ? "The next game starts by itself" : "The game is over";
  const startLabel = person ? "Start" : state.gameOver ? (state.countdown ? "Next game…" : "Game over") : state.running ? "Pause" : state.started ? "Resume" : "Start";
  const stepReason = person ? TWO_BOTS : state.gameOver ? "The game is over" : state.running ? "Pause to step" : "Waiting for the bot";
  return {
    evalBar: state.networkPublished && state.showEvaluation,
    start: { ...usable(!person && !state.gameOver, startReason), label: startLabel },
    step: usable(state.canStep, stepReason),
    speed: usable(!person, TWO_BOTS),
    undo: usable(state.canUndo, person ? "No move of yours to undo" : "Only a person's moves can be undone"),
    retry: usable(state.failed, "Only after a bot could not move"),
    autoPlay: usable(!person, TWO_BOTS),
    alternateSides: usable(!person && state.autoEnabled, person ? TWO_BOTS : "Turn on auto-play first"),
    variedOpenings: usable(!person, TWO_BOTS),
    cancel: usable(state.countdown, "Only while the next game counts down"),
    showEvaluation: usable(state.networkPublished, NEEDS_NETWORK),
    analysis: usable(state.networkPublished, NEEDS_NETWORK),
  };
}
