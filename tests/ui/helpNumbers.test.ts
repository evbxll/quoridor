import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { botOf } from "../../src/ui/bots";
import { fillNumbers } from "../../src/ui/view/controls";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const blurbs = [...html.matchAll(/data-help="([^"]*)"/g)].map((match) => match[1]!);

describe("numbers in blurbs", () => {
  it("fills every {name} in the page's blurbs, leaving no braces", () => {
    expect(blurbs.length).toBeGreaterThan(10);
    for (const blurb of blurbs) expect(fillNumbers(blurb), blurb).not.toMatch(/[{}]/);
  });

  it("quotes the presets' own budgets", () => {
    expect(fillNumbers("Fast {fast}, Strong {strong}")).toBe(`Fast ${botOf("fast").simulations}, Strong ${botOf("strong").simulations}`);
  });

  it("refuses a name it does not know", () => {
    expect(() => fillNumbers("{nope}")).toThrow(/nope/);
  });
});
