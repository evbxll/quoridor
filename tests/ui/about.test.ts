import { describe, expect, it } from "vitest";
import { parseCard } from "../../src/model/card";
import { ANSWER_KEY_ASIDE, CARD_FAILED, hasPathPlanes, levelRows, networkLead } from "../../src/ui/view/about";
import { cardJson, fcCardJson } from "../helpers/cards";

const conv = parseCard(cardJson("conv", { sizes: [5, 7, 9, 11, 13] }));
const fc = parseCard(fcCardJson("fc"));

describe("the Heuristic tab's table of levels", () => {
  it("lists every level with what it plays with and its positions a move, from the presets", () => {
    expect(levelRows()).toEqual([
      ["Beginner", "Shortest paths", "5, picks loosely"],
      ["Normal", "Shortest paths", "100"],
      ["Fast", "Network", "32"],
      ["Strong", "Network", "200"],
    ]);
  });
});

describe("a network's tab in About the bots", () => {
  it("says in plain sentences how the network is built and what it is given", () => {
    expect(networkLead(conv)).toBe(
      "Scores every wall with one small filter slid across the board, so the same network plays every board size. It is given each player's shortest path as input.",
    );
    expect(networkLead(fc)).toBe(
      "The classic AlphaZero design: a dense layer with separate weights for every move. It plays 9 × 9 only and sees only the board, with no path inputs.",
    );
  });

  it("gets the answer-key aside only when its inputs include shortest paths or goal distances", () => {
    expect(hasPathPlanes(conv.planeNames)).toBe(true);
    expect(hasPathPlanes(fc.planeNames)).toBe(false);
    expect(hasPathPlanes(["mover goal distance"])).toBe(true);
  });

  it("passes the public text audit, and names no rating", async () => {
    const { forbiddenIn } = await import("../../scripts/verify-dist.mjs");
    for (const text of [networkLead(conv), networkLead(fc), ANSWER_KEY_ASIDE, CARD_FAILED]) {
      expect(forbiddenIn(text)).toEqual([]);
      expect(text).not.toMatch(/elo/i);
    }
  });
});
