import { afterEach, describe, expect, it } from "vitest";
import { botOf, setMainModel, setModelLabel } from "../../src/ui/bots";
import { HUMAN } from "../../src/ui/controller";
import { barBlurb, markerBlurb, type BarInput, type MarkerInput } from "../../src/ui/evalTip";

const marker = (over: Partial<MarkerInput>): MarkerInput => ({ side: "p2", seat: botOf("fast"), p1Percent: 59, source: { move: 14, bot: botOf("fast") }, viewingPast: false, ...over });
const bar = (over: Partial<BarInput>): BarInput => ({ percent: 62, stale: false, unavailable: false, failed: false, ply: 14, network: "Convolutional", ...over });

describe("a marker's blurb", () => {
  afterEach(() => setMainModel(null));

  it("names the bot by its model and strength, and gives that player's chance, before which move", () => {
    setModelLabel("conv", "Convolutional");
    setMainModel("conv");
    expect(markerBlurb(marker({}))).toBe("Convolutional (Fast) gave Player 2 41% to win before move 14 (its latest estimate).");
  });

  it("gives the named player's own chance, whichever side it is", () => {
    expect(markerBlurb(marker({ side: "p1", seat: botOf("normal"), p1Percent: 75, source: { move: 13, bot: botOf("normal") } }))).toBe(
      "Normal gave Player 1 75% to win before move 13 (its latest estimate).",
    );
  });

  it("handles the extremes", () => {
    expect(markerBlurb(marker({ p1Percent: 0 }))).toContain("Player 2 100% to win");
    expect(markerBlurb(marker({ p1Percent: 100 }))).toContain("Player 2 0% to win");
  });

  it("says when the estimate is the latest up to an earlier position being viewed", () => {
    expect(markerBlurb(marker({ viewingPast: true }))).toMatch(/\(the latest estimate up to this position\)\.$/);
  });

  it("says there is no estimate before the bot has moved, or for a person", () => {
    expect(markerBlurb(marker({ p1Percent: null, source: null }))).toBe("Player 2 has not moved yet.");
    expect(markerBlurb(marker({ seat: HUMAN, p1Percent: null, source: null }))).toBe("Player 2 is a person: no estimate.");
  });

  it("names the bot that made the estimate when the seat has changed hands", () => {
    expect(markerBlurb(marker({ seat: botOf("normal") }))).toBe("Neural network (Fast) gave Player 2 41% to win before move 14 (its latest estimate). Player 2 is now Normal.");
    expect(markerBlurb(marker({ seat: HUMAN }))).toMatch(/Player 2 is now a person\.$/);
  });
});

describe("the eval bar's blurb", () => {
  it("names the network, the move, and each player's chance", () => {
    expect(barBlurb(bar({}))).toBe("Convolutional at move 14: Player 1 62%, Player 2 38%.");
    expect(barBlurb(bar({ ply: 0, percent: 50 }))).toBe("Convolutional at the start: Player 1 50%, Player 2 50%.");
  });

  it("handles the extremes", () => {
    expect(barBlurb(bar({ percent: 0 }))).toContain("Player 1 0%, Player 2 100%");
    expect(barBlurb(bar({ percent: 100 }))).toContain("Player 1 100%, Player 2 0%");
  });

  it("says the kept percentage is from before this move while it is read, or after a failure", () => {
    expect(barBlurb(bar({ stale: true }))).toBe("Player 1 62%, Player 2 38% before move 14. Reading move 14…");
    expect(barBlurb(bar({ stale: true, failed: true }))).toBe("Player 1 62%, Player 2 38% before move 14. Could not read move 14.");
  });

  it("says when there is nothing to show", () => {
    expect(barBlurb(bar({ percent: null }))).toBe("Reading move 14…");
    expect(barBlurb(bar({ percent: null, failed: true }))).toBe("No estimate for move 14: the search failed.");
    expect(barBlurb(bar({ percent: null, unavailable: true }))).toBe("No estimate: the network is not ready.");
  });
});
