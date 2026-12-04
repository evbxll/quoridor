import { describe, expect, it } from "vitest";
import { botOf, withModel } from "../../src/ui/bots";
import { HUMAN } from "../../src/ui/controller";
import { type Change, DEFAULT_PREFERENCES, readPreferences, savePreferences, seatFor, type Settings, settingsAfter } from "../../src/ui/settings";

const DENSE = withModel(botOf("strong"), "dense-v1");
/** Every setting at a value other than its default, so a change that reset one to the default would show. */
const START: Settings = {
  speed: "slow",
  autoPlay: false,
  alternateSides: false,
  variedOpenings: false,
  showEvaluation: false,
  analysis: true,
  size: 11,
  seats: { p1: HUMAN, p2: DENSE },
};
type Key = keyof Settings;
const KEYS = Object.keys(START) as Key[];

/** Every change the page makes, and the only settings each may change. Anything not listed must stay as it was. */
const CHANGES: readonly [string, Change, readonly Key[]][] = [
  ["choose a speed", { kind: "speed", speed: "instant" }, ["speed"]],
  ["switch auto-play", { kind: "autoPlay", on: true }, ["autoPlay"]],
  ["switch Alternate sides", { kind: "alternateSides", on: true }, ["alternateSides"]],
  ["switch Varied openings", { kind: "variedOpenings", on: true }, ["variedOpenings"]],
  ["switch the evaluation bar", { kind: "showEvaluation", on: true }, ["showEvaluation"]],
  ["switch Best moves", { kind: "analysis", on: false }, ["analysis"]],
  ["choose a board size and press New game", { kind: "size", size: 7 }, ["size"]],
  ["choose a seat", { kind: "seat", side: "p1", seat: botOf("normal") }, ["seats"]],
  ["Swap sides", { kind: "swapSides" }, ["seats"]],
  ["New game", { kind: "newGame" }, []],
  ["open a link or a recorded game", { kind: "openGame" }, []],
  ["auto-play starts the next game", { kind: "nextAutoGame" }, []],
  ["a network finishes downloading", { kind: "modelReady" }, []],
  ["switch the theme", { kind: "theme" }, []],
];

describe("each setting", () => {
  for (const [what, change, allowed] of CHANGES) {
    it(`stays as it was when you ${what}, except ${allowed.length === 0 ? "none" : allowed.join(", ")}`, () => {
      const after = settingsAfter(START, change);
      for (const key of KEYS) {
        if (allowed.includes(key)) expect(after[key], key).not.toEqual(START[key]);
        else expect(after[key], key).toEqual(START[key]);
      }
    });
  }

  it("changes one seat only, the other as it was", () => {
    expect(settingsAfter(START, { kind: "seat", side: "p1", seat: botOf("normal") }).seats).toEqual({ p1: botOf("normal"), p2: DENSE });
    expect(settingsAfter(START, { kind: "swapSides" }).seats).toEqual({ p1: DENSE, p2: HUMAN });
  });
});

describe("a seat on a board its network cannot play", () => {
  const offered = (id: string, size: number): boolean => id !== "dense-v1" || size === 9;

  it("is played there by the board's main network, at the same strength, or by Normal where no network plays", () => {
    expect(seatFor(DENSE, 7, { any: true, offered })).toEqual(botOf("strong"));
    expect(seatFor(DENSE, 13, { any: false, offered })).toEqual(botOf("normal"));
  });

  it("comes back as chosen on a board it plays, since the choice itself never changes", () => {
    const chosen = settingsAfter(START, { kind: "size", size: 7 }).seats.p2;
    expect(chosen).toEqual(DENSE);
    expect(seatFor(chosen, 9, { any: true, offered })).toEqual(DENSE);
  });

  it("leaves a person and a heuristic bot as they are", () => {
    expect(seatFor(HUMAN, 7, { any: false, offered })).toBe(HUMAN);
    expect(seatFor(botOf("beginner"), 7, { any: false, offered })).toEqual(botOf("beginner"));
  });
});

describe("the kept preferences", () => {
  const storage = () => {
    const items = new Map<string, string>();
    return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  };

  it("come back as saved", () => {
    const store = storage();
    savePreferences(store, START);
    expect(readPreferences(store)).toEqual({ speed: "slow", autoPlay: false, alternateSides: false, variedOpenings: false, analysis: true });
  });

  it("are the defaults where nothing is kept, the storage is blocked, or a value is not one of ours", () => {
    expect(readPreferences(null)).toEqual(DEFAULT_PREFERENCES);
    const store = storage();
    store.items.set("quoridor.preferences.v1", JSON.stringify({ speed: "warp", autoPlay: "yes", analysis: true }));
    expect(readPreferences(store)).toEqual({ ...DEFAULT_PREFERENCES, analysis: true });
    store.items.set("quoridor.preferences.v1", "{ nope");
    expect(readPreferences(store)).toEqual(DEFAULT_PREFERENCES);
  });
});
