import { describe, expect, it } from "vitest";
import {
  type Bot,
  botDescription,
  botLabel,
  botOf,
  botSummary,
  capFor,
  engineName,
  minVisitShareOf,
  NETWORK_VARY_MIN_VISIT_SHARE,
  PRESETS,
  presetOf,
  snapToPreset,
  temperatureOf,
  withModel,
} from "../../src/ui/bots";

describe("presets", () => {
  it("map to the engine, simulations and move choice the design gives them", () => {
    expect(PRESETS.map((p) => [p.id, p.label, p.engine, p.simulations, p.vary])).toEqual([
      ["beginner", "Beginner", "heuristic", 5, true],
      ["normal", "Normal", "heuristic", 100, false],
      ["fast", "Fast", "network", 32, false],
      ["strong", "Strong", "network", 200, false],
    ]);
  });

  it("fit under their engine's cap on every site size, so a seat never asks for more than a board allows", () => {
    for (const preset of PRESETS) for (const size of [5, 7, 9, 11, 13]) expect(preset.simulations).toBeLessThanOrEqual(capFor(preset.engine, size));
  });

  it("are each their own nearest preset", () => {
    for (const preset of PRESETS) expect(snapToPreset(botOf(preset.id))).toBe(preset);
  });

  it("say what each plays with", () => {
    expect(PRESETS.map(botSummary)).toEqual([
      "5 searches a move, varied",
      "100 searches a move",
      "32 searches a move",
      "200 searches a move",
    ]);
  });

  it("each have a one-line description for the seat picker's blurb, with no rating in it", () => {
    expect(PRESETS.map(botDescription)).toEqual([
      "Searches 5 positions a move by shortest-path distances, with varied picks",
      "Searches 100 positions a move by shortest-path distances",
      "The neural network, searching 32 positions a move",
      "The neural network, searching 200 positions a move",
    ]);
    for (const preset of PRESETS) expect(botDescription(preset)).not.toMatch(/elo|rating|ladder/i);
  });
});

describe("a bot's name", () => {
  const normal = botOf("normal");
  const strong = botOf("fast");

  it("is its preset's level and its engine: Beginner/Normal (heuristic), Strong/Strong (neural net)", () => {
    expect(PRESETS.map(botLabel)).toEqual(["Beginner (heuristic)", "Normal (heuristic)", "Fast (neural net)", "Strong (neural net)"]);
    expect(engineName("heuristic")).toBe("heuristic");
    expect(engineName("network")).toBe("neural net");
  });

  it("is Custom, with the engine, when engine, simulations and vary together match no preset", () => {
    expect(presetOf({ ...normal, simulations: 200 })).toBeNull();
    expect(botLabel({ ...normal, simulations: 200 })).toBe("Custom (heuristic)");
    expect(botLabel({ ...normal, vary: true })).toBe("Custom (heuristic)");
    expect(botLabel({ ...strong, simulations: 64 })).toBe("Custom (neural net)");
    expect(botLabel({ ...strong, vary: true })).toBe("Custom (neural net)");
    expect(botLabel({ engine: "network", simulations: 1, vary: false })).toBe("Custom (neural net)");
  });

  it("depends on the engine as well: the same simulations on the other engine are Custom", () => {
    expect(botLabel({ engine: "network", simulations: 100, vary: false })).toBe("Custom (neural net)");
    expect(botLabel({ engine: "heuristic", simulations: 32, vary: false })).toBe("Custom (heuristic)");
    expect(botLabel({ engine: "heuristic", simulations: 200, vary: false })).toBe("Custom (heuristic)");
  });

  it("does not depend on the model, which is chosen apart from the level", () => {
    expect(botLabel(withModel(strong, "some-gallery-model"))).toBe("Fast (neural net)");
    expect(botLabel(withModel({ ...strong, simulations: 64 }, "some-gallery-model"))).toBe("Custom (neural net)");
  });

  it("is Custom while its settings are off a preset (a game kept from before), the preset's name again when its values return", () => {
    const names = [
      { ...strong, simulations: 64 },
      { ...strong, simulations: 200 },
      { ...strong, simulations: 32 },
      { ...strong, vary: true },
      { ...strong, vary: false },
    ].map(botLabel);
    expect(names).toEqual(["Custom (neural net)", "Strong (neural net)", "Fast (neural net)", "Custom (neural net)", "Fast (neural net)"]);
    expect([5, 1, 5].map((simulations) => botLabel({ engine: "heuristic", simulations, vary: true }))).toEqual(["Beginner (heuristic)", "Custom (heuristic)", "Beginner (heuristic)"]);
  });
});

describe("caps", () => {
  it("hold the network to 800 on 5 to 9 and 400 on 11 and 13, the heuristic to 1,600", () => {
    expect([5, 7, 9, 11, 13].map((size) => capFor("network", size))).toEqual([800, 800, 800, 400, 400]);
    expect([5, 7, 9, 11, 13].map((size) => capFor("heuristic", size))).toEqual([1600, 1600, 1600, 1600, 1600]);
  });
});
describe("move choice", () => {
  it("sets a visit-share cutoff only for a varied network bot", () => {
    expect(minVisitShareOf({ engine: "network", simulations: 32, vary: true })).toBe(NETWORK_VARY_MIN_VISIT_SHARE);
    expect(NETWORK_VARY_MIN_VISIT_SHARE).toBe(0.5);
    expect(minVisitShareOf(botOf("beginner"))).toBe(0);
    expect(minVisitShareOf({ engine: "heuristic", simulations: 1600, vary: true })).toBe(0);
    for (const id of ["normal", "fast", "strong"] as const) expect(minVisitShareOf(botOf(id))).toBe(0);
  });

  it("samples at temperature 1 when moves vary and plays the most visited at 0 otherwise", () => {
    expect(temperatureOf(botOf("beginner"))).toBe(1);
    expect(temperatureOf(botOf("normal"))).toBe(0);
    expect(temperatureOf({ ...botOf("strong"), vary: true })).toBe(1);
  });
});
