import { describe, expect, it } from "vitest";
import { type Bot, botLabel, botOf, PRESETS, withModel } from "../../src/ui/bots";
import { HUMAN } from "../../src/ui/controller";
import { choiceOf, ENGINE_GROUPS, playerAfterChoice, seatAfterChoice, type SeatState } from "../../src/ui/seatChoice";

const GALLERY_MODEL = "s9-fpu-basic-g112";

describe("the seat select's entries", () => {
  it("group every preset under its engine, heuristic first", () => {
    expect(ENGINE_GROUPS.map((group) => [group.label, PRESETS.filter((preset) => preset.engine === group.engine).map((preset) => preset.id)])).toEqual([
      ["Heuristic", ["beginner", "normal"]],
      ["Neural network", ["fast", "strong"]],
    ]);
  });

  it("show Human, the preset, or for other settings the nearest preset of the bot's own engine", () => {
    expect(choiceOf(HUMAN)).toBe(HUMAN);
    for (const preset of PRESETS) expect(choiceOf(botOf(preset.id))).toBe(preset.id);
    expect(choiceOf({ ...botOf("normal"), simulations: 400 })).toBe("normal");
    expect(choiceOf({ ...botOf("fast"), vary: true })).toBe("fast");
  });

  it("show a network preset with a gallery model as that preset: the model is not part of the level", () => {
    expect(choiceOf(withModel(botOf("strong"), GALLERY_MODEL))).toBe("strong");
  });
});

describe("choosing an entry", () => {
  it("seats a person, or a preset's bot with the preset's settings", () => {
    expect(playerAfterChoice(botOf("fast"), HUMAN)).toBe(HUMAN);
    expect(playerAfterChoice(HUMAN, "normal")).toEqual(botOf("normal"));
    expect(playerAfterChoice({ ...botOf("normal"), simulations: 1600, vary: true }, "beginner")).toEqual(botOf("beginner"));
  });

  it("resets a Custom bot to the preset's settings and name", () => {
    const customNormal = { ...botOf("normal"), simulations: 400, vary: true };
    expect(botLabel(customNormal)).toBe("Custom (heuristic)");
    expect(botLabel(playerAfterChoice(customNormal, "normal") as Bot)).toBe("Normal (heuristic)");
    expect(botLabel(playerAfterChoice(customNormal, "fast") as Bot)).toBe("Fast (neural net)");
    expect(botLabel(playerAfterChoice({ ...botOf("fast"), simulations: 64 }, "fast") as Bot)).toBe("Fast (neural net)");
  });

  it("keeps the network model from one network level to another", () => {
    expect(playerAfterChoice(withModel(botOf("fast"), GALLERY_MODEL), "strong")).toEqual(withModel(botOf("strong"), GALLERY_MODEL));
    expect(playerAfterChoice(withModel({ ...botOf("fast"), simulations: 800 }, GALLERY_MODEL), "fast")).toEqual(withModel(botOf("fast"), GALLERY_MODEL));
  });

  it("drops the model when the engine changes, so a heuristic never holds one and a network chosen afresh is the main one", () => {
    const heuristic = playerAfterChoice(withModel(botOf("strong"), GALLERY_MODEL), "normal")!;
    expect(heuristic).toEqual(botOf("normal"));
    expect(heuristic !== HUMAN && "model" in heuristic).toBe(false);
    expect(playerAfterChoice(heuristic, "fast")).toEqual(botOf("fast"));
    expect(playerAfterChoice(HUMAN, "strong")).toEqual(botOf("strong"));
  });

  it("changes nothing for an entry that is no choice", () => {
    expect(playerAfterChoice(botOf("fast"), "other")).toBeNull();
    expect(playerAfterChoice(HUMAN, "other")).toBeNull();
  });
});

describe("a seat's state after a choice", () => {
  const max: SeatState = { human: false, bot: botOf("strong"), model: GALLERY_MODEL };

  it("drops a gallery model on the way to a heuristic or a person, so a network chosen later is the main one", () => {
    const normal = seatAfterChoice(max, "normal")!;
    expect(normal).toEqual({ human: false, bot: botOf("normal"), model: undefined });
    expect(seatAfterChoice(normal, "fast")).toEqual({ human: false, bot: botOf("fast"), model: undefined });
    const person = seatAfterChoice(max, HUMAN)!;
    expect(person.human).toBe(true);
    expect(person.model).toBeUndefined();
    expect(seatAfterChoice(person, "strong")!.model).toBeUndefined();
  });

  it("keeps it from one network level to another, and changes nothing for an entry that is no choice", () => {
    expect(seatAfterChoice(max, "fast")).toEqual({ human: false, bot: botOf("fast"), model: GALLERY_MODEL });
    expect(seatAfterChoice(max, "other")).toBeNull();
  });
});
