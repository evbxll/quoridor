import { describe, expect, it } from "vitest";
import { botOf, PRESETS, withModel } from "../../src/ui/bots";
import { HUMAN } from "../../src/ui/controller";
import { MAIN_MODEL } from "../../src/ui/modelInfo";
import { choiceOf, HEURISTIC_CHOICES, networkChoice, playerAfterChoice, STRENGTHS, strengthOf, withStrength } from "../../src/ui/seatChoice";

const GALLERY_MODEL = "dense-v1";

describe("a seat's picker", () => {
  it("offers Human, the two heuristic levels, and networks by model; the network budgets are the strengths", () => {
    expect(HEURISTIC_CHOICES).toEqual(["beginner", "normal"]);
    expect(STRENGTHS.map((strength) => botOf(strength).simulations)).toEqual([32, 200]);
    expect(PRESETS.map((preset) => preset.id)).toEqual(["beginner", "normal", "fast", "strong"]);
  });

  it("shows Human, the heuristic level (the nearest for other settings), or the network the bot plays with", () => {
    expect(choiceOf(HUMAN)).toBe(HUMAN);
    expect(choiceOf(botOf("beginner"))).toBe("beginner");
    expect(choiceOf({ ...botOf("normal"), simulations: 400 })).toBe("normal");
    expect(choiceOf(botOf("fast"))).toBe(networkChoice(MAIN_MODEL));
    expect(choiceOf(botOf("strong"))).toBe(networkChoice(MAIN_MODEL));
    expect(choiceOf(withModel(botOf("strong"), GALLERY_MODEL))).toBe(networkChoice(GALLERY_MODEL));
  });
});

describe("choosing an entry", () => {
  it("seats a person or a heuristic level", () => {
    expect(playerAfterChoice(botOf("fast"), HUMAN)).toBe(HUMAN);
    expect(playerAfterChoice(HUMAN, "normal")).toEqual(botOf("normal"));
    expect(playerAfterChoice(withModel(botOf("strong"), GALLERY_MODEL), "beginner")).toEqual(botOf("beginner"));
  });

  it("seats a network with its model (none for the main one), keeping the strength a network seat had, Fast otherwise", () => {
    expect(playerAfterChoice(HUMAN, networkChoice(GALLERY_MODEL))).toEqual(withModel(botOf("fast"), GALLERY_MODEL));
    expect(playerAfterChoice(botOf("normal"), networkChoice(MAIN_MODEL))).toEqual(botOf("fast"));
    expect(playerAfterChoice(botOf("strong"), networkChoice(GALLERY_MODEL))).toEqual(withModel(botOf("strong"), GALLERY_MODEL));
    expect(playerAfterChoice(withModel(botOf("strong"), GALLERY_MODEL), networkChoice(MAIN_MODEL))).toEqual(botOf("strong"));
  });

  it("changes nothing for an entry that is no choice", () => {
    expect(playerAfterChoice(botOf("fast"), "other")).toBeNull();
    expect(playerAfterChoice(HUMAN, "fast")).toBeNull();
  });
});

describe("a network seat's strength", () => {
  it("is Fast or Strong, the nearer for other budgets, and changes the budget only, keeping the model", () => {
    expect(strengthOf(botOf("fast"))).toBe("fast");
    expect(strengthOf({ ...botOf("fast"), simulations: 100 })).toBe("strong");
    expect(withStrength(withModel(botOf("fast"), GALLERY_MODEL), "strong")).toEqual(withModel(botOf("strong"), GALLERY_MODEL));
    expect(withStrength(botOf("strong"), "fast")).toEqual(botOf("fast"));
  });
});
