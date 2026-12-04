import { describe, expect, it } from "vitest";
import { botOf } from "../../src/ui/bots";
import { HUMAN, type Players } from "../../src/ui/controller";
import { type ControlInputs, type Controls, controlStates } from "../../src/ui/controlRules";

const BOT = botOf("normal");
const TWO_BOTS: Players = { p1: BOT, p2: BOT };
const PERSON: Players = { p1: HUMAN, p2: BOT };
/** A fresh game of two bots, paused, with a network published. */
const FRESH: ControlInputs = {
  players: TWO_BOTS,
  networkPublished: true,
  showEvaluation: true,
  gameOver: false,
  running: false,
  started: false,
  canStep: true,
  canUndo: false,
  failed: false,
  autoEnabled: true,
  countdown: false,
};
const states = (change: Partial<ControlInputs>): Controls => controlStates({ ...FRESH, ...change });
/** The controls that can be used, by name. */
const enabled = (controls: Controls): string[] =>
  Object.entries(controls)
    .filter(([, value]) => typeof value === "object" && value.enabled)
    .map(([name]) => name);

describe("controlStates", () => {
  it("lets two bots be started, stepped, paced and auto-played; nothing to undo or retry", () => {
    const controls = states({});
    expect(enabled(controls)).toEqual(["start", "step", "speed", "autoPlay", "alternateSides", "variedOpenings", "showEvaluation", "analysis"]);
    expect(controls.start.label).toBe("Start");
    expect(controls.undo.reason).toBe("Only a person's moves can be undone");
    expect(controls.retry.reason).toBe("Only after a bot could not move");
    expect(controls.cancel.reason).toBe("Only while the next game counts down");
  });

  it("greys out Start, Step, Speed and auto-play while a person plays, and Undo until they have moved", () => {
    for (const players of [PERSON, { p1: BOT, p2: HUMAN }, { p1: HUMAN, p2: HUMAN }] as const) {
      const controls = states({ players, canStep: false });
      expect(enabled(controls)).toEqual(["showEvaluation", "analysis"]);
      for (const name of ["start", "step", "speed", "autoPlay", "alternateSides", "variedOpenings"] as const) expect(controls[name].reason, name).toBe("Only when two bots play");
      expect(controls.start.label).toBe("Start");
      expect(controls.undo.reason).toBe("No move of yours to undo");
    }
    expect(states({ players: PERSON, canStep: false, canUndo: true, started: true }).undo).toEqual({ enabled: true, reason: "" });
  });

  it("says Pause while two bots play on, and Resume once paused part-way", () => {
    const running = states({ running: true, started: true, canStep: false });
    expect(running.start).toEqual({ enabled: true, reason: "", label: "Pause" });
    expect(running.step.reason).toBe("Pause to step");
    expect(states({ started: true }).start.label).toBe("Resume");
    expect(states({ canStep: false }).step.reason).toBe("Waiting for the bot");
  });

  it("blocks Start and Step for two bots whose game is over, and enables Cancel only during the countdown", () => {
    const over = states({ gameOver: true, started: true, canStep: false });
    expect(over.start).toEqual({ enabled: false, reason: "The game is over", label: "Game over" });
    expect(over.step.reason).toBe("The game is over");
    expect(over.cancel.enabled).toBe(false);
    const counting = states({ gameOver: true, started: true, canStep: false, countdown: true });
    expect(counting.start).toEqual({ enabled: false, reason: "The next game starts by itself", label: "Next game…" });
    expect(counting.cancel).toEqual({ enabled: true, reason: "" });
    // A person's finished game keeps Start as it was: greyed out for the person.
    expect(states({ players: PERSON, gameOver: true, canStep: false }).start.label).toBe("Start");
  });

  it("enables the auto-play options only with auto-play on", () => {
    expect(states({ autoEnabled: false }).alternateSides).toEqual({ enabled: false, reason: "Turn on auto-play first" });
    expect(states({ autoEnabled: false }).variedOpenings.enabled).toBe(true);
    expect(states({ autoEnabled: false }).autoPlay.enabled).toBe(true);
  });

  it("enables Retry only after a failure, for a person or two bots", () => {
    expect(states({ failed: true }).retry.enabled).toBe(true);
    expect(states({ players: PERSON, failed: true }).retry.enabled).toBe(true);
  });

  it("greys out both View choices without a network, and shows no bar", () => {
    for (const players of [TWO_BOTS, PERSON]) {
      const controls = states({ players, networkPublished: false });
      expect(controls.showEvaluation).toEqual({ enabled: false, reason: "Needs the network" });
      expect(controls.analysis).toEqual({ enabled: false, reason: "Needs the network" });
      expect(controls.evalBar).toBe(false);
    }
  });

  it("shows the bar as the Evaluation bar choice says, whoever plays", () => {
    expect(states({ players: PERSON, showEvaluation: false }).evalBar).toBe(false);
    expect(states({ players: PERSON, showEvaluation: true }).evalBar).toBe(true);
    expect(states({ showEvaluation: false }).evalBar).toBe(false);
    expect(states({ showEvaluation: true }).evalBar).toBe(true);
  });
});
