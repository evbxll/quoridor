import { describe, expect, it } from "vitest";
import { parseCard } from "../../src/model/card";
import { ANSWER_KEY_ASIDE, hasPathPlanes, networkLead } from "../../src/ui/view/about";
import { cardJson, fcCardJson } from "../helpers/cards";

const conv = parseCard(cardJson("conv", { sizes: [5, 7, 9, 11, 13] }));
const fc = parseCard(fcCardJson("fc"));

describe("a network's tab in About the bots", () => {
  it("says what sets the network apart: its last layers, its inputs and the boards it plays", () => {
    expect(networkLead(conv)).toBe(
      "Convolutional all the way to its outputs, so the same weights play every board size. It is handed the shortest paths as inputs. Trained on 9 × 9; also plays 5 × 5, 7 × 7, 11 × 11 and 13 × 13.",
    );
    expect(networkLead(fc)).toBe(
      "Its last layers are fully connected and sized for one board, so it plays only the board it learned on. It sees only the walls and the pawns, and works out the paths itself. Trained on 9 × 9.",
    );
  });

  it("gets the answer-key aside only when its inputs include shortest paths or goal distances", () => {
    expect(hasPathPlanes(conv.planeNames)).toBe(true);
    expect(hasPathPlanes(fc.planeNames)).toBe(false);
    expect(hasPathPlanes(["mover goal distance"])).toBe(true);
  });

  it("passes the public text audit, and names no rating", async () => {
    const { forbiddenIn } = await import("../../scripts/verify-dist.mjs");
    for (const text of [networkLead(conv), networkLead(fc), ANSWER_KEY_ASIDE]) {
      expect(forbiddenIn(text)).toEqual([]);
      expect(text).not.toMatch(/elo/i);
    }
  });
});
