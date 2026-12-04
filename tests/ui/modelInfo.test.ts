import { describe, expect, it } from "vitest";
import { type ModelCard, parseCard } from "../../src/model/card";
import { botLabel, botOf, botSummary, modelName, presetOf, sameBot, setModelLabel, withModel } from "../../src/ui/bots";
import { disabledReason, MAIN_MODEL, modelTitle, networkChoices, playsText } from "../../src/ui/modelInfo";
import { cardJson, fcCardJson } from "../helpers/cards";

const conv = (id: string): ModelCard => parseCard(cardJson(id));
const fc = parseCard(fcCardJson("test-fc"));
const CARDS: Record<string, ModelCard> = { "test-main": conv("test-main"), "test-older": conv("test-older"), "test-fc": fc };
const PUBLISHED = ["test-main", "test-older", "test-fc"];
const choices = (size: number, cards = CARDS, failed: string[] = [], mainId: string | null = "test-main") =>
  networkChoices({ mainId, published: PUBLISHED, card: (id) => cards[id] ?? null, size, cardFailed: (id) => failed.includes(id) });

describe("the network entries of a seat's picker", () => {
  it("list every published network once, the board's main network first, each by its card's display name", () => {
    expect(choices(9)).toEqual([
      { value: MAIN_MODEL, label: "Convolutional", reason: null },
      { value: "test-older", label: "Convolutional", reason: null },
      { value: "test-fc", label: "Fully connected", reason: null },
    ]);
  });

  it("keep a network that cannot play the board, with the reason", () => {
    expect(choices(7).find((choice) => choice.value === "test-fc")).toEqual({ value: "test-fc", label: "Fully connected", reason: "Plays 9 × 9 only" });
    const narrow = parseCard(cardJson("test-older", { sizes: [9] }));
    expect(disabledReason(narrow, 11)).toBe("Not offered on 11 × 11");
    expect(disabledReason(narrow, 9)).toBeNull();
  });

  it("cannot be picked before its card is read, and says when that card is not coming", () => {
    const some = { "test-older": CARDS["test-older"]! };
    expect(choices(7, some)).toEqual([
      { value: MAIN_MODEL, label: "Neural network", reason: null },
      { value: "test-older", label: "Convolutional", reason: null },
      { value: "test-fc", label: "Another network", reason: "Loading" },
    ]);
    expect(choices(9, {}, ["test-fc"]).find((choice) => choice.value === "test-fc")!.reason).toBe("Its card could not be read");
  });

  it("have no main entry where no network plays the board", () => {
    expect(choices(13, CARDS, [], null).map((choice) => choice.value)).toEqual(PUBLISHED);
  });

  it("name a model by its card's display name, and as another network until its card is read", () => {
    expect(modelTitle(CARDS["test-older"]!)).toBe("Convolutional");
    expect(modelTitle(parseCard(cardJson("x", { display_name: "Dense" })))).toBe("Dense");
    expect(modelTitle(null)).toBe("Another network");
  });
});

describe("a bot's model in its identity", () => {
  const strong = botOf("fast");

  it("makes two bots with different models different bots, and no model the main model", () => {
    expect(sameBot(strong, withModel(strong, undefined))).toBe(true);
    expect(sameBot(strong, withModel(strong, "test-older"))).toBe(false);
    expect(sameBot(withModel(strong, "test-older"), withModel(strong, "test-older"))).toBe(true);
    expect(sameBot(withModel(strong, "test-older"), withModel(strong, "test-oldest"))).toBe(false);
  });

  it("keeps the preset's name with any model, and names the model in the summary", () => {
    const other = withModel(strong, "test-older");
    expect(presetOf(other)?.id).toBe("fast");
    expect(botLabel(other)).toBe("Fast (neural net)");
    expect(botSummary(strong)).toBe("32 searches a move");
    setModelLabel("test-older", "Conv, gen 50");
    expect(modelName("test-older")).toBe("Conv, gen 50");
    expect(botSummary(other)).toBe("32 searches a move, Conv, gen 50");
  });

  it("gives a heuristic bot no model", () => {
    expect(withModel(botOf("normal"), "test-older")).toEqual(botOf("normal"));
  });
});

describe("where a model plays", () => {
  it("says the trained size and the other sizes the card lists, in order", () => {
    expect(playsText(parseCard(cardJson("m", { sizes: [13, 5, 9, 7, 11] })))).toBe("Trained on 9 × 9; also plays 5 × 5, 7 × 7, 11 × 11 and 13 × 13.");
    expect(playsText(parseCard(cardJson("m", { sizes: [9, 11] })))).toBe("Trained on 9 × 9; also plays 11 × 11.");
    expect(playsText(parseCard(cardJson("m", { sizes: [9] })))).toBe("Trained on 9 × 9.");
    expect(playsText(fc)).toBe("Trained on 9 × 9.");
  });

  it("passes the public text audit", async () => {
    const { forbiddenIn } = await import("../../scripts/verify-dist.mjs");
    expect(forbiddenIn(playsText(parseCard(cardJson("m", { sizes: [5, 7, 9, 11, 13] }))))).toEqual([]);
  });
});
