import { describe, expect, it } from "vitest";
import { Game } from "../../src/engine/game";
import { botOf, capitalized, modelName, PRESETS, withModel } from "../../src/ui/bots";
import { HUMAN, type Player, type Players } from "../../src/ui/controller";
import { keepNote, takeNote } from "../../src/ui/persistence";
import { addressOf, FIRST_VISIT_PLAYERS, isOwnAddress, keptAfterSeat, keptAfterSwap, parseSeat, personFirst, readSetup, seatCode, seatsForLink, seatsOf, type Setup, setupText } from "../../src/ui/setupLink";

const DEFAULTS: Players = { p1: HUMAN, p2: botOf("fast") };
const SEATS: readonly Player[] = [HUMAN, ...PRESETS.map((preset) => botOf(preset.id)), withModel(botOf("strong"), "s9-fpu-basic-g112")];

describe("seat codes", () => {
  it("are short", () => {
    expect(SEATS.map((seat) => seatCode(seat))).toEqual(["p", "h5v", "h100", "n32", "n200", "n200~s9-fpu-basic-g112"]);
  });

  it("name a network's model and strength: the main model by its id once it is known, a heuristic bot none", () => {
    expect(SEATS.map((seat) => seatCode(seat, "conv-main"))).toEqual(["p", "h5v", "h100", "n32~conv-main", "n200~conv-main", "n200~s9-fpu-basic-g112"]);
    expect(addressOf("#n=9&m=e2", { p1: botOf("fast"), p2: botOf("normal") }, "conv-main")).toBe("#n=9&p1=n32~conv-main&p2=h100&m=e2");
  });

  it("read back to the same seat", () => {
    for (const seat of SEATS) expect(parseSeat(seatCode(seat))).toEqual(seat);
  });

  it("read old network codes as the strength nearest their simulations: n32 is Fast, n200 Strong, on the model they name or the main one", () => {
    expect(parseSeat("n32")).toEqual(botOf("fast"));
    expect(parseSeat("n200")).toEqual(botOf("strong"));
    expect(parseSeat("n100~dense-v1")).toEqual(withModel(botOf("strong"), "dense-v1")); // 200/100 < 100/32
    expect(parseSeat("n32~conv-main")).toEqual(withModel(botOf("fast"), "conv-main"));
  });

  it("refuse anything else, so a hostile or broken link cannot seat it", () => {
    for (const bad of ["", "P", "x32", "n", "n-5", "n32 ", "n1234567", "n32vv", "n32~", "n32~../model", "n32~a/b", "h100~some-model", "n32~" + "a".repeat(81), "human", "<script>"]) {
      expect(parseSeat(bad), bad).toBeNull();
    }
  });
});

describe("other settings in an older link or a kept setup", () => {
  it("are read as the preset of the same engine nearest in simulations by ratio, with the preset's own Vary moves", () => {
    // Heuristic presets: Beginner 5 (varied), Normal 100. Network presets: Strong 32, Max 200.
    expect(parseSeat("h37")).toEqual(botOf("normal")); // 100/37 < 37/5
    expect(parseSeat("h20")).toEqual(botOf("beginner")); // 20/5 < 100/20
    expect(parseSeat("h1600v")).toEqual(botOf("normal"));
    expect(parseSeat("h0")).toEqual(botOf("beginner"));
    expect(parseSeat("h100v")).toEqual(botOf("normal"));
    expect(parseSeat("n1")).toEqual(botOf("fast"));
    expect(parseSeat("n33")).toEqual(botOf("fast"));
    expect(parseSeat("n64v")).toEqual(botOf("fast")); // 64/32 < 200/64
    expect(parseSeat("n999999~some-model")).toEqual(withModel(botOf("strong"), "some-model"));
  });

  it("come back as presets from the kept setup too, and are written as presets after", () => {
    const old = "n=9&p1=h200&p2=n64v";
    const kept = readSetup(old, DEFAULTS)!;
    expect(kept.players).toEqual({ p1: botOf("normal"), p2: botOf("fast") });
    expect(setupText(kept)).toBe("n=9&p1=h100&p2=n32");
  });
});

describe("the page's address", () => {
  const game = new Game(9);
  game.playMove("e2");
  game.playMove("e8");

  it("puts both seats after the board size and before the moves", () => {
    expect(addressOf(game.toHash(), DEFAULTS)).toBe("#n=9&p1=p&p2=n32&m=e2.e8");
    expect(addressOf("#n=7&m=", { p1: botOf("normal"), p2: botOf("beginner") })).toBe("#n=7&p1=h100&p2=h5v&m=");
  });

  it("still replays as the same game", () => {
    expect(Game.fromHash(addressOf(game.toHash(), DEFAULTS)).toHash()).toBe(game.toHash());
  });

  it("gives back the seats it names", () => {
    const players: Players = { p1: withModel(botOf("strong"), "s9-fpu-basic-g112"), p2: HUMAN };
    expect(seatsOf(addressOf(game.toHash(), players))).toEqual({ seats: players, unreadable: [] });
  });

  it("names no seats in an older link, which opens as before", () => {
    expect(seatsOf("#n=9&m=e2.e8")).toBeNull();
    expect(seatsOf("")).toBeNull();
  });

  it("lists a seat it cannot read, or that is named twice, and keeps the other", () => {
    expect(seatsOf("#n=9&p1=zz&p2=h100&m=")).toEqual({ seats: { p2: botOf("normal") }, unreadable: ["p1"] });
    expect(seatsOf("#n=9&p1=p&p1=n32&p2=h100")).toEqual({ seats: { p2: botOf("normal") }, unreadable: ["p1"] });
    expect(seatsOf("#n=9&p2=p")).toEqual({ seats: { p2: HUMAN }, unreadable: ["p1"] });
  });
});

describe("the setup kept between visits", () => {
  const players: Players = { p1: botOf("beginner"), p2: withModel(botOf("fast"), "s9-fpu-basic-g112") };

  it("reads back what was kept", () => {
    expect(setupText({ size: 7, players })).toBe("n=7&p1=h5v&p2=n32~s9-fpu-basic-g112");
    expect(readSetup(setupText({ size: 7, players }), DEFAULTS)).toEqual({ size: 7, players });
  });

  it("is ignored when missing or for a board the site does not offer", () => {
    for (const text of [null, "", "garbage", "n=15&p1=p&p2=p", "n=9.0&p1=p&p2=p", "n=9", "n=-9&p1=p&p2=p"]) expect(readSetup(text, DEFAULTS), String(text)).toBeNull();
  });

  it("takes the default for a seat it cannot read", () => {
    expect(readSetup("n=9&p1=h100&p2=???", DEFAULTS)).toEqual({ size: 9, players: { p1: botOf("normal"), p2: DEFAULTS.p2 } });
  });
});

describe("a board of 13 x 13 in links and kept setups", () => {
  it("is read back from a kept setup and from a link", () => {
    const players: Players = { p1: botOf("normal"), p2: botOf("normal") };
    expect(readSetup(setupText({ size: 13, players }), DEFAULTS)).toEqual({ size: 13, players });
    expect(Game.fromHash("#n=13&m=g2.g12").size).toBe(13);
  });
});

describe("the first visit's seats", () => {
  it("are Normal against Strong, two bots", () => {
    expect(FIRST_VISIT_PLAYERS).toEqual({ p1: botOf("normal"), p2: botOf("fast") });
    expect(personFirst(FIRST_VISIT_PLAYERS)).toBe(FIRST_VISIT_PLAYERS);
  });

  it("are not what a link falls back to: a link that names no seat well still gets a person against Strong", () => {
    expect(seatsForLink(seatsOf("#n=9&p1=zz&p2=zz")!, DEFAULTS, 0)).toEqual(DEFAULTS);
  });
});

describe("opening a link", () => {
  const strong = botOf("fast");

  it("lets the person move first on a fresh position, and keeps a game in progress as the link has it", () => {
    const botFirst = seatsOf("#n=9&p1=n32&p2=p&m=")!;
    expect(seatsForLink(botFirst, DEFAULTS, 0)).toEqual({ p1: HUMAN, p2: strong });
    expect(seatsForLink(botFirst, DEFAULTS, 3)).toEqual({ p1: strong, p2: HUMAN });
    expect(personFirst({ p1: strong, p2: botOf("normal") })).toEqual({ p1: strong, p2: botOf("normal") });
  });

  it("takes the default for a seat it cannot read", () => {
    expect(seatsForLink(seatsOf("#n=9&p1=zz&p2=h100")!, DEFAULTS, 4)).toEqual({ p1: HUMAN, p2: botOf("normal") });
  });

  it("needs no opening when the address is the page's own", () => {
    expect(isOwnAddress("#n=9&p1=p&p2=n32&m=e2", "#n=9&m=e2", DEFAULTS)).toBe(true);
    expect(isOwnAddress("#n=9&m=e2", "#n=9&m=e2", DEFAULTS)).toBe(false);
    expect(isOwnAddress("#n=9&p1=p&p2=h100&m=e2", "#n=9&m=e2", DEFAULTS)).toBe(false);
  });
});

describe("what the page keeps of the person's choices", () => {
  const kept: Setup = { size: 7, players: { p1: HUMAN, p2: botOf("strong") } };

  it("changes one seat, or swaps them, and nothing else", () => {
    expect(keptAfterSeat(kept, "p1", botOf("normal"))).toEqual({ size: 7, players: { p1: botOf("normal"), p2: botOf("strong") } });
    expect(keptAfterSwap(kept)).toEqual({ size: 7, players: { p1: botOf("strong"), p2: HUMAN } });
  });

  it("keeps a seat the page swapped in on its own out of it: only the edited seat is taken from the controls", () => {
    // The network was off, so the page seated Normal for player 2; the person then edits player 1.
    expect(keptAfterSeat(kept, "p1", botOf("beginner")).players.p2).toEqual(botOf("strong"));
  });
});

describe("a sentence kept across the page's one reload", () => {
  const store = (): Pick<Storage, "getItem" | "setItem" | "removeItem"> => {
    const items = new Map<string, string>();
    return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value), removeItem: (key) => void items.delete(key) };
  };

  it("is said once on the next page, and only soon after", () => {
    const tab = store();
    keepNote("Part of the link could not be read.", 1000, tab);
    expect(takeNote(2000, tab)).toBe("Part of the link could not be read.");
    expect(takeNote(2000, tab)).toBeNull();
    keepNote("Old.", 1000, tab);
    expect(takeNote(60_000, tab)).toBeNull();
  });

  it("is dropped when storage is blocked or holds something else", () => {
    expect(takeNote(0, null)).toBeNull();
    const tab = store();
    tab.setItem("quoridor.note", "{not json");
    expect(takeNote(0, tab)).toBeNull();
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => undefined };
    expect(() => keepNote("x", 0, broken)).not.toThrow();
    expect(takeNote(0, broken)).toBeNull();
  });
});

describe("a model's name in words", () => {
  it("is never its id: a model whose card is not read is the chosen network", () => {
    expect(modelName("no-such-model")).toBe("the chosen network");
    expect(capitalized(modelName("no-such-model"))).toBe("The chosen network");
  });
});
