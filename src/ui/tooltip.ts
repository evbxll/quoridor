/** Why a blurb is showing; it stays while any reason holds. */
export type TipReason = "hover" | "focus" | "tap";

/**
 * Which blurb is open and why. One blurb is open at a time. Pointer leave and
 * blur drop only their own reason, so a blurb opened by a tap or by focus does
 * not vanish when the mouse passes over and away.
 */
export class TipState {
  private current: string | null = null;
  private reasons = new Set<TipReason>();

  /** The open blurb's id, or null. */
  get open(): string | null {
    return this.current;
  }

  /** A reason for `id` to show. Moving to another blurb replaces the first. */
  add(id: string, reason: TipReason): void {
    if (this.current !== id) this.reasons.clear();
    this.current = id;
    this.reasons.add(reason);
  }

  /** Drops one reason of `id`; the blurb closes when none is left. A reason of a blurb that is no longer open is ignored. */
  remove(id: string, reason: TipReason): void {
    if (this.current !== id) return;
    this.reasons.delete(reason);
    if (this.reasons.size === 0) this.current = null;
  }

  /** A tap on a marker: opens its blurb, or closes it when a tap had opened it. Closing drops every reason, so the focus a tap gave does not keep it open. */
  tap(id: string): void {
    if (this.current === id && this.reasons.has("tap")) this.close();
    else this.add(id, "tap");
  }

  /** Closes whatever is open (Escape, a tap elsewhere). */
  close(): void {
    this.current = null;
    this.reasons.clear();
  }
}

/** How long the pointer rests on a trigger before its blurb opens, so moving across the page flashes none. */
export const HOVER_DELAY_MS = 400;
/** The shorter rest that opens a blurb while another is already open: moving along a row of controls, as in a toolbar. */
export const HOVER_NEXT_DELAY_MS = 100;
/** How long a blurb stays after the pointer leaves, so crossing a gap to the next trigger does not flicker. */
export const LEAVE_DELAY_MS = 150;

/**
 * When the pointer opens and closes blurbs: a blurb opens once the pointer has rested on its trigger
 * (`HOVER_DELAY_MS`, or `HOVER_NEXT_DELAY_MS` while one is open) and closes a moment after it leaves. Focus and taps
 * go straight to the `TipState`; this only times the pointer. It has no DOM; `changed` is called when it opened or closed one.
 */
export class HoverIntent {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly state: TipState,
    private readonly changed: () => void,
  ) {}

  /** The pointer came onto the trigger of blurb `id`. */
  enter(id: string): void {
    this.cancel();
    const delay = this.state.open === null ? HOVER_DELAY_MS : HOVER_NEXT_DELAY_MS;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.state.add(id, "hover");
      this.changed();
    }, delay);
  }

  /** The pointer left the trigger of blurb `id`: a blurb still waiting to open does not; an open one closes after a moment. */
  leave(id: string): void {
    this.cancel();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.state.remove(id, "hover");
      this.changed();
    }, LEAVE_DELAY_MS);
  }

  /** Drops a pending open or close (Escape, a touch). */
  cancel(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}

let helpCount = 0;

/**
 * Gives `trigger` a blurb that reads `text`, opened like every other blurb (hover, focus, tap). The blurb is made on
 * first use, hidden at the end of the page, and `described` (the trigger itself by default) names it in its
 * `aria-describedby`; later calls change its text in place.
 */
export function setHelp(trigger: HTMLElement, text: string, described: HTMLElement = trigger): void {
  const doc = trigger.ownerDocument;
  let tip = trigger.dataset["tip"] === undefined ? null : doc.getElementById(trigger.dataset["tip"]);
  if (tip === null) {
    tip = doc.createElement("div");
    tip.id = `help-${++helpCount}`;
    tip.className = "tip";
    tip.setAttribute("role", "tooltip");
    tip.hidden = true;
    doc.body.append(tip);
    trigger.dataset["tip"] = tip.id;
    const named = described.getAttribute("aria-describedby");
    described.setAttribute("aria-describedby", named === null ? tip.id : `${named} ${tip.id}`);
  }
  if (tip.textContent !== text) tip.textContent = text;
}

/** The element a blurb describes: a label's own control, or the trigger itself. */
const describedBy = (trigger: HTMLElement): HTMLElement => (trigger instanceof HTMLLabelElement ? (trigger.querySelector<HTMLElement>("input, select") ?? trigger) : trigger);

/** The blurb of a control marked `data-help`: what it does, then `extra`, then why it cannot be used now, if it cannot. */
export function drawHelp(trigger: HTMLElement, reason = "", extra = ""): void {
  const parts = [trigger.dataset["help"] ?? "", extra, reason === "" ? "" : `${reason}.`];
  setHelp(trigger, parts.filter((part) => part !== "").join(" "), describedBy(trigger));
}
/** Space between a marker and its blurb, and the least space left at the viewport's edge. */
const GAP = 8;

/** Where a blurb of `size` goes beside a trigger: to its right, or its left if that does not fit, kept inside the viewport. */
export function placeTip(trigger: DOMRect, size: { width: number; height: number }, viewport: { width: number; height: number }): { left: number; top: number } {
  let left = trigger.right + GAP;
  if (left + size.width > viewport.width - GAP) left = trigger.left - GAP - size.width;
  left = Math.max(GAP, Math.min(left, viewport.width - GAP - size.width));
  const top = Math.max(GAP, Math.min(trigger.top + trigger.height / 2 - size.height / 2, viewport.height - GAP - size.height));
  return { left, top };
}

/**
 * Shows blurbs for elements marked `data-tip="<blurb id>"`. A blurb is a
 * `role="tooltip"` element the trigger already names in `aria-describedby`;
 * it stays in the document (hidden) so that description is always there.
 * It opens once the mouse has rested on its trigger (`HoverIntent`), at once on
 * keyboard focus and on a touch tap, and closes on Escape, a tap elsewhere,
 * focus leaving, and a moment after the pointer leaves.
 * A blurb is descriptive only: it takes no pointer events, so the pointer
 * cannot hold it open, and a click or tap on the board under it goes through.
 */
export class Tooltips {
  private readonly state = new TipState();
  private readonly hover = new HoverIntent(this.state, () => {
    // The blurb goes beside the trigger the pointer rested on only once it opens, so an open one does not jump early.
    if (this.hovered !== null && this.state.open === this.hovered.getAttribute("data-tip")) this.anchor = this.hovered;
    this.draw();
  });
  /** The trigger the pointer is on or last left. */
  private hovered: Element | null = null;
  /** A touch is down or just lifted: the focus it gives is not a reason of its own. */
  private touching = false;
  /** The element the open blurb is placed beside: the one last pointed at, focused or tapped. */
  private anchor: Element | null = null;

  constructor(private readonly doc: Document) {
    doc.addEventListener("pointerover", (event) => this.pointer(event, true));
    doc.addEventListener("pointerout", (event) => this.pointer(event, false));
    doc.addEventListener("focusin", (event) => this.focus(event, true));
    doc.addEventListener("focusout", (event) => this.focus(event, false));
    doc.addEventListener("pointerdown", (event) => this.down(event));
    doc.addEventListener("pointerup", (event) => this.up(event));
    doc.addEventListener("pointercancel", () => this.release());
    doc.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.state.open !== null) {
        this.hover.cancel();
        this.state.close();
        this.draw();
      }
    });
    const reposition = (): void => this.draw();
    doc.defaultView?.addEventListener("resize", reposition);
    doc.addEventListener("scroll", reposition, true);
    doc.addEventListener("toggle", reposition, true);
  }

  /** Draws again after the blurb's text or its trigger changed: closes a blurb whose trigger is gone, and places an open one. */
  refresh(): void {
    this.draw();
  }

  /** The trigger at or around `target` and the id of the blurb it opens. Blurbs take no pointer events, so only triggers are ever hit. */
  private tipOf(target: EventTarget | null): { id: string; trigger: Element } | null {
    const trigger = target instanceof Element ? target.closest("[data-tip]") : null;
    return trigger === null ? null : { id: trigger.getAttribute("data-tip")!, trigger };
  }

  private pointer(event: PointerEvent, over: boolean): void {
    if (event.pointerType === "touch") return;
    const hit = this.tipOf(event.target);
    if (hit === null) return;
    if (over) {
      this.hovered = hit.trigger;
      this.hover.enter(hit.id);
    } else this.hover.leave(hit.id);
  }

  private focus(event: FocusEvent, into: boolean): void {
    const hit = this.tipOf(event.target);
    if (hit === null) return;
    if (into) {
      // A click focuses a button too; only keyboard focus opens a blurb at once, the pointer waits for its rest.
      if (this.touching || !(event.target as Element).matches(":focus-visible")) return;
      this.anchor = hit.trigger;
      this.state.add(hit.id, "focus");
    } else this.state.remove(hit.id, "focus");
    this.draw();
  }

  private down(event: PointerEvent): void {
    if (event.pointerType !== "touch") return;
    this.touching = true;
    if (this.tipOf(event.target) === null) {
      this.state.close();
      this.draw();
    }
  }

  private up(event: PointerEvent): void {
    if (event.pointerType === "touch") {
      const hit = this.tipOf(event.target);
      if (hit !== null) {
        this.anchor = hit.trigger;
        this.state.tap(hit.id);
        this.draw();
      }
    }
    this.release();
  }

  private release(): void {
    // The focus a tap gives arrives with the pointer events, before this runs.
    setTimeout(() => (this.touching = false), 0);
  }

  private draw(): void {
    const open = this.state.open;
    for (const tip of this.doc.querySelectorAll<HTMLElement>('[role="tooltip"]')) {
      const trigger = this.anchor;
      // A popover's summary says nothing more while the popover it opens is showing.
      const popoverOpen = trigger?.matches("details[open] > summary") ?? false;
      const shown = tip.id === open && trigger !== null && !popoverOpen && tip.textContent !== "" &&trigger.getClientRects().length > 0 && getComputedStyle(trigger).visibility !== "hidden";
      if (!shown && tip.hidden) continue;
      tip.hidden = !shown;
      if (shown) {
        const view = this.doc.documentElement;
        const spot = placeTip(trigger.getBoundingClientRect(), { width: tip.offsetWidth, height: tip.offsetHeight }, { width: view.clientWidth, height: view.clientHeight });
        tip.style.left = `${spot.left}px`;
        tip.style.top = `${spot.top}px`;
      }
    }
  }
}
