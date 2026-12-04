import { type ModelCard, supportsSize } from "../model/card";

/** The value of a seat's network entry for the main model: whichever the index names for the board, so it follows the board size. */
export const MAIN_MODEL = "";

/** One network entry of a seat's picker. */
export interface NetworkChoice {
  /** `MAIN_MODEL` for the main bot, else the model id. */
  readonly value: string;
  readonly label: string;
  /** Why it cannot be picked on this board ("Plays 9 × 9 only"), or null if it can. */
  readonly reason: string | null;
}

/** What the entries are made from. */
export interface ChoiceInput {
  /** The model that plays the board size (the index's `bots`), or null before it is known or when none does. */
  readonly mainId: string | null;
  /** Every published model, in the index's order. */
  readonly published: readonly string[];
  /** The card of a model if it has been read. */
  readonly card: (id: string) => ModelCard | null;
  /** The board size of the game. */
  readonly size: number;
  /** Whether reading the model's card failed, so it is not worth waiting for. */
  readonly cardFailed: (id: string) => boolean;
}

/** A model in words: its card's display name ("Convolutional"). Before its card is read, "Another network": an id is never shown. */
export function modelTitle(card: ModelCard | null): string {
  return card === null ? "Another network" : card.displayName;
}

const board = (size: number): string => `${size} × ${size}`;

/** Why the model cannot be picked for this size, or null if it can. A model whose card is not read yet cannot be told to play the size, so it waits. */
export function disabledReason(card: ModelCard | null, size: number): string | null {
  if (card === null) return "Loading";
  if (supportsSize(card, size)) return null;
  return card.network.head === "fc" ? `Plays ${board(card.trainedSize)} only` : `Not offered on ${board(size)}`;
}

/**
 * The network entries of a seat's picker, one per published model: the board's main network first (it plays any
 * seat that names no model), then the others in the published order. One that cannot play the board stays listed with
 * its reason; so does one whose card is not read yet. None while no network plays the board and none other is published.
 */
export function networkChoices(input: ChoiceInput): NetworkChoice[] {
  const main: NetworkChoice[] = input.mainId === null ? [] : [{ value: MAIN_MODEL, label: input.card(input.mainId)?.displayName ?? "Neural network", reason: null }];
  const others = input.published.filter((id) => id !== input.mainId);
  return [
    ...main,
    ...others.map((id) => {
      const card = input.card(id);
      return { value: id, label: modelTitle(card), reason: card === null && input.cardFailed(id) ? "Its card could not be read" : disabledReason(card, input.size) };
    }),
  ];
}

/** The board sizes a model plays, in words: "Trained on 9 × 9; also plays 5 × 5, 7 × 7, 11 × 11 and 13 × 13." */
export function playsText(card: ModelCard): string {
  const others = card.sizes.filter((size) => size !== card.trainedSize).sort((a, b) => a - b).map(board);
  const trained = `Trained on ${board(card.trainedSize)}`;
  if (others.length === 0) return `${trained}.`;
  const list = others.length === 1 ? others[0]! : `${others.slice(0, -1).join(", ")} and ${others.at(-1)}`;
  return `${trained}; also plays ${list}.`;
}
