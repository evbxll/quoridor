import { describe, expect, it } from "vitest";
import {
  type Bot,
  botLabel,
  botOf,
  botSummary,
  capFor,
  describeEstimate,
  engineName,
  estimateMs,
  fitTo,
  formatMs,
  MEASURED_ARCHITECTURE,
  minVisitShareOf,
  NETWORK_VARY_MIN_VISIT_SHARE,
  nearestStep,
  PRESETS,
  presetOf,
  shortEstimate,
  stepsFor,
  temperatureOf,
  withModel,
} from "../../src/ui/bots";

describe("presets", () => {
  it("map to the engine, simulations and move choice the design gives them", () => {
    expect(PRESETS.map((p) => [p.id, p.label, p.engine, p.simulations, p.vary])).toEqual([
      ["beginner", "Beginner", "heuristic", 5, true],
      ["normal", "Normal", "heuristic", 100, false],
      ["strong", "Strong", "network", 32, false],
      ["max", "Max", "network", 200, false],
    ]);
  });

  it("are every one a step of its engine's control on every site size", () => {
    for (const preset of PRESETS) for (const size of [5, 7, 9, 11, 13]) expect(stepsFor(preset.engine, size)).toContain(preset.simulations);
  });

  it("say what each plays with", () => {
    expect(PRESETS.map(botSummary)).toEqual([
      "5 searches a move, varied",
      "100 searches a move",
      "32 searches a move",
      "200 searches a move",
    ]);
  });
});

describe("a bot's name", () => {
  const normal = botOf("normal");
  const strong = botOf("strong");

  it("is its preset's level and its engine: Beginner/Normal (heuristic), Strong/Max (neural net)", () => {
    expect(PRESETS.map(botLabel)).toEqual(["Beginner (heuristic)", "Normal (heuristic)", "Strong (neural net)", "Max (neural net)"]);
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
    expect(botLabel(withModel(strong, "some-gallery-model"))).toBe("Strong (neural net)");
    expect(botLabel(withModel({ ...strong, simulations: 64 }, "some-gallery-model"))).toBe("Custom (neural net)");
  });

  it("follows the slider and Vary moves: Custom while off a preset, the preset's name again when its values return", () => {
    const names = [
      { ...strong, simulations: 64 },
      { ...strong, simulations: 200 },
      { ...strong, simulations: 32 },
      { ...strong, vary: true },
      { ...strong, vary: false },
    ].map(botLabel);
    expect(names).toEqual(["Custom (neural net)", "Max (neural net)", "Strong (neural net)", "Custom (neural net)", "Strong (neural net)"]);
    expect([5, 1, 5].map((simulations) => botLabel({ engine: "heuristic", simulations, vary: true }))).toEqual(["Beginner (heuristic)", "Custom (heuristic)", "Beginner (heuristic)"]);
  });
});

describe("simulation steps and caps", () => {
  it("offer the network 1 to 800 on 5 to 9 and 1 to 400 on 11 and 13", () => {
    const all = [1, 8, 16, 32, 64, 100, 200, 400, 800];
    for (const size of [5, 7, 9]) expect(stepsFor("network", size)).toEqual(all);
    expect(stepsFor("network", 11)).toEqual(all.slice(0, -1));
    expect(stepsFor("network", 13)).toEqual(all.slice(0, -1));
    expect([5, 7, 9, 11, 13].map((size) => capFor("network", size))).toEqual([800, 800, 800, 400, 400]);
  });

  it("offer the heuristic 1 to 1,600 on every size", () => {
    for (const size of [5, 7, 9, 11, 13]) {
      expect(stepsFor("heuristic", size)).toEqual([1, 5, 25, 50, 100, 200, 400, 800, 1600]);
      expect(capFor("heuristic", size)).toBe(1600);
    }
  });

  it("move a setting to the nearest step, the lower on a tie", () => {
    expect(nearestStep("network", 9, 33)).toBe(32);
    expect(nearestStep("network", 9, 48)).toBe(32);
    expect(nearestStep("network", 9, 1000)).toBe(800);
    expect(nearestStep("network", 11, 800)).toBe(400);
    expect(nearestStep("heuristic", 9, 3)).toBe(1);
    expect(nearestStep("heuristic", 9, 4)).toBe(5);
  });

  it("fit a bot to a smaller cap and leave one that fits as it is", () => {
    const max: Bot = { engine: "network", simulations: 800, vary: false };
    expect(fitTo(max, 11)).toEqual({ engine: "network", simulations: 400, vary: false });
    expect(fitTo(max, 9)).toBe(max);
  });
});

describe("move choice", () => {
  it("sets a visit-share cutoff only for a varied network bot", () => {
    expect(minVisitShareOf({ engine: "network", simulations: 32, vary: true })).toBe(NETWORK_VARY_MIN_VISIT_SHARE);
    expect(NETWORK_VARY_MIN_VISIT_SHARE).toBe(0.5);
    expect(minVisitShareOf(botOf("beginner"))).toBe(0);
    expect(minVisitShareOf({ engine: "heuristic", simulations: 1600, vary: true })).toBe(0);
    for (const id of ["normal", "strong", "max"] as const) expect(minVisitShareOf(botOf(id))).toBe(0);
  });

  it("samples at temperature 1 when moves vary and plays the most visited at 0 otherwise", () => {
    expect(temperatureOf(botOf("beginner"))).toBe(1);
    expect(temperatureOf(botOf("normal"))).toBe(0);
    expect(temperatureOf({ ...botOf("max"), vary: true })).toBe(1);
  });
});

describe("time estimates", () => {
  const network = (simulations: number): Bot => ({ engine: "network", simulations, vary: false });

  it("are the measured medians at the measured budgets", () => {
    expect(estimateMs(network(32), 9)).toEqual({ ms: 155, kind: "measured" });
    expect(estimateMs(network(200), 9)).toEqual({ ms: 635, kind: "measured" });
    expect(estimateMs(network(400), 9)).toEqual({ ms: 2377, kind: "measured" });
    expect(estimateMs(network(800), 9)).toEqual({ ms: 3865, kind: "measured" });
    expect(estimateMs(network(32), 5)).toEqual({ ms: 50, kind: "measured" });
    expect(estimateMs(network(200), 11)).toEqual({ ms: 848, kind: "measured" });
  });

  it("are interpolated between measured budgets and marked as estimates", () => {
    const between = estimateMs(network(100), 9)!;
    expect(between.kind).toBe("estimate");
    expect(between.ms).toBeCloseTo(155 + ((635 - 155) * (100 - 32)) / (200 - 32), 6);
    const below = estimateMs(network(1), 9)!;
    expect(below.kind).toBe("estimate");
    expect(below.ms).toBeCloseTo(155 / 32, 6);
    expect(estimateMs(network(64), 9)!.ms).toBeGreaterThan(155);
    expect(estimateMs(network(64), 9)!.ms).toBeLessThan(estimateMs(network(100), 9)!.ms);
  });

  it("are unmeasured above the last measured budget", () => {
    expect(estimateMs(network(400), 7)).toBeNull();
    expect(estimateMs(network(400), 11)).toBeNull();
    expect(describeEstimate(network(400), 11)).toBe("Time a move: unmeasured on 11 × 11.");
  });

  it("are unmeasured for another make of network, and keyed by make, not by model id", () => {
    expect(MEASURED_ARCHITECTURE).toBe("conv-128x8");
    expect(estimateMs(network(32), 9, "fc-128x8")).toBeNull();
    expect(estimateMs(network(32), 9, "some-model-id")).toBeNull();
    expect(estimateMs(network(32), 9, MEASURED_ARCHITECTURE)).toEqual({ ms: 155, kind: "measured" });
  });

  it("are only scaled estimates on 13x13, never shown as measured, and unmeasured past the scaled budgets or off the table", () => {
    expect(estimateMs(network(32), 13)).toEqual({ ms: 260, kind: "estimate" });
    expect(estimateMs(network(200), 13)).toEqual({ ms: 1130, kind: "estimate" });
    expect(estimateMs(network(100), 13)!.kind).toBe("estimate");
    expect(estimateMs(network(400), 13)).toBeNull();
    expect(estimateMs(network(32), 13, "fc-128x8")).toBeNull();
    expect(estimateMs(network(32), 15)).toBeNull();
    expect(describeEstimate(network(32), 13)).toBe("Roughly 0.3 s a move on a fast desktop; weaker devices are slower.");
    // The estimate sits above the 11 x 11 time at the same budget.
    expect(estimateMs(network(32), 13)!.ms).toBeGreaterThan(estimateMs(network(32), 11)!.ms);
    expect(estimateMs(network(200), 13)!.ms).toBeGreaterThan(estimateMs(network(200), 11)!.ms);
  });

  it("are derived for the heuristic from Normal's time, in proportion to simulations, and always an estimate", () => {
    const heuristic = (simulations: number): Bot => ({ engine: "heuristic", simulations, vary: false });
    expect(estimateMs(heuristic(100), 9)).toEqual({ ms: 14, kind: "estimate" });
    expect(estimateMs(heuristic(1600), 9)).toEqual({ ms: 224, kind: "estimate" });
    expect(estimateMs(heuristic(5), 11)!.ms).toBeCloseTo(1.2, 6);
    expect(estimateMs(heuristic(100), 13)).toEqual({ ms: 52, kind: "estimate" });
    expect(estimateMs(heuristic(100), 15)).toBeNull();
  });

  it("read as one sentence with the machine and the note that weaker devices are slower; a time not measured at this budget is rough", () => {
    expect(describeEstimate(network(32), 9)).toBe("About 0.2 s a move on a fast desktop; weaker devices are slower.");
    expect(describeEstimate(network(100), 9)).toBe("Roughly 0.3 s a move on a fast desktop; weaker devices are slower.");
    expect(describeEstimate({ engine: "heuristic", simulations: 100, vary: false }, 9)).toBe("Roughly 14 ms a move on a fast desktop; weaker devices are slower.");
  });

  it("read short beside the simulations, with ~ for a time not measured at this budget", () => {
    expect(shortEstimate(network(32), 9)).toBe("0.2 s/move");
    expect(shortEstimate(network(100), 9)).toBe("~0.3 s/move");
    expect(shortEstimate({ engine: "heuristic", simulations: 100, vary: false }, 9)).toBe("~14 ms/move");
    expect(shortEstimate(network(400), 11)).toBe("unmeasured");
  });
  it("format as ms below a tenth of a second, seconds with a decimal below ten, whole seconds above", () => {
    expect([1, 50, 99.6, 155, 635, 3865, 9949, 14200].map(formatMs)).toEqual(["1 ms", "50 ms", "100 ms", "0.2 s", "0.6 s", "3.9 s", "9.9 s", "14 s"]);
  });
});
