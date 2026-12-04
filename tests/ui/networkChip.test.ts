import { describe, expect, it } from "vitest";
import type { ModelState } from "../../src/model/manager";
import { leastReady } from "../../src/ui/view/network";

const ready: ModelState = { status: "ready", model: "m", fromCache: true, saved: true };
const downloading: ModelState = { status: "downloading", loaded: 1, total: 10 };
const failed: ModelState = { status: "failed", message: "x", kind: "network" };

describe("the network chip", () => {
  it("shows the main network when the seats play no other", () => {
    expect(leastReady(ready, [])).toBe(ready);
  });

  it("never says ready while a seat's own network is still downloading or has failed", () => {
    expect(leastReady(ready, [{ name: "Fully connected", state: downloading }])).toBe(downloading);
    expect(leastReady(downloading, [{ name: "Fully connected", state: failed }])).toBe(failed);
  });

  it("keeps the main network's state on a tie", () => {
    const other: ModelState = { status: "ready", model: "n", fromCache: false, saved: true };
    expect(leastReady(ready, [{ name: "Fully connected", state: other }])).toBe(ready);
  });
});
