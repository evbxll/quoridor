import { type GameRecord, playersOf } from "./history";
import { addressOf } from "./setupLink";

/** The address that opens a recorded game: its board size, both of its players as they were, and its moves. */
export function recordHash(record: GameRecord): string {
  return addressOf(`#n=${record.size}&m=${record.moves}`, playersOf(record));
}

/** The part of the browser that opening a recorded game uses: the address's hash, and adding an entry to the session history. */
export interface Navigation {
  readonly hash: string;
  push(hash: string): void;
}

/**
 * Opens a recorded game in place with `open`, and returns what it returns. Its address gets its own history entry
 * first, so Back returns to the game before; the page does not wait for a change of address, which it could rewrite
 * before reading it.
 */
export function openRecordAt(record: GameRecord, navigation: Navigation, open: (hash: string) => boolean): boolean {
  const hash = recordHash(record);
  if (navigation.hash !== hash) navigation.push(hash);
  return open(hash);
}

/** What the copy button says, and for how long it says how a copy went. */
const COPY_LABEL = "Copy game link";
const COPIED_MS = 1500;

/** Rewrites the address bar to `hash` if it differs. Some browsers throw if the address is rewritten too often, and a progress bar needs no new address. */
export function syncAddress(hash: string): void {
  if (location.hash !== hash) history.replaceState(null, "", hash);
}

/** Copies the page's address to the clipboard and says how it went, aloud and on the button: "Copied" or "Copy failed" for a moment, at the button's fixed width. */
export function copyLink(announce: (text: string) => void, button: HTMLButtonElement): void {
  const show = (text: string): void => {
    button.textContent = text;
    setTimeout(() => (button.textContent = COPY_LABEL), COPIED_MS);
  };
  navigator.clipboard.writeText(location.href).then(
    () => {
      show("Copied");
      announce("Link copied.");
    },
    () => {
      show("Copy failed");
      announce("Could not copy; the link is in the address bar.");
    },
  );
}
