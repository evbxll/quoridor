import { afterEach, describe, expect, it } from "vitest";
import {
  botDescription,
  botLabel,
  botOf,
  modelName,
  NETWORK_NAME,
  capFor,
  minVisitShareOf,
  NETWORK_VARY_MIN_VISIT_SHARE,
  PRESETS,
  setMainModel,
  setModelLabel,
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

  it("each have a one-line description for the seat picker's blurb, in positions a move, with no rating in it", () => {
    expect(PRESETS.map(botDescription)).toEqual([
      "Shortest-path search, 5 positions a move, picked loosely",
      "Shortest-path search, 100 positions a move",
      "Neural network search, 32 positions a move",
      "Neural network search, 200 positions a move",
    ]);
    for (const preset of PRESETS) expect(botDescription(preset)).not.toMatch(/elo|rating|ladder/i);
  });
});

describe("a bot's name", () => {
  afterEach(() => setMainModel(null));

  it("is its level for a heuristic bot, and its model with its strength for a network bot", () => {
    setModelLabel("conv", "Convolutional");
    setModelLabel("dense", "Fully connected");
    setMainModel("conv");
    expect(PRESETS.map(botLabel)).toEqual(["Beginner", "Normal", "Convolutional (Fast)", "Convolutional (Strong)"]);
    expect(botLabel(withModel(botOf("strong"), "dense"))).toBe("Fully connected (Strong)");
  });

  it("is Neural network before the model's card is read, never an id", () => {
    expect(botLabel(botOf("fast"))).toBe("Neural network (Fast)");
    expect(botLabel(withModel(botOf("fast"), "unread-model-id"))).toBe("Neural network (Fast)");
    expect(modelName("unread-model-id")).toBe(NETWORK_NAME);
  });

  it("names a bot whose settings match no preset (a game kept from before) by the nearest one", () => {
    expect(botLabel({ ...botOf("normal"), simulations: 200 })).toBe("Normal");
    expect(botLabel({ engine: "heuristic", simulations: 1, vary: true })).toBe("Beginner");
    expect(botLabel({ ...botOf("fast"), simulations: 64, vary: true })).toBe("Neural network (Fast)");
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
