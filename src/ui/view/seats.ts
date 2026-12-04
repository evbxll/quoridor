import type { GameState } from "../../engine/state";
import { botLabel } from "../bots";
import { type GameController, HUMAN, type Players, samePlayer, type Side } from "../controller";
import { element } from "../dom";
import type { SeatControls } from "../seatControls";
import { seatNote } from "../status";
import { setHelp } from "../tooltip";

const SIDES = ["p1", "p2"] as const;

/**
 * Draws both seats: the pickers (the settings), the note in the heading (thinking, waiting, or who plays this game when
 * a link or auto-play seated someone else than the settings), whose turn it is and the walls left. `chosen` is who the
 * settings seat on this board; `network` says where the network, or the gallery model with that id, stands.
 */
export function drawSeats(
  state: GameState,
  controller: GameController,
  viewingPast: boolean,
  controls: Readonly<Record<Side, SeatControls>>,
  chosen: Players,
  network: (modelId: string | null) => string,
): void {
  for (const side of SIDES) {
    const toMove = controller.result === null && controller.mover === side && !viewingPast;
    const playing = controller.players[side];
    const own = samePlayer(playing, chosen[side]) ? "" : `This game: ${playing === HUMAN ? "Human" : botLabel(playing)}`;
    const note = seatNote(controller, side, toMove, network) || own;
    controls[side].draw();
    const noteElement = element(`note-${side}`, HTMLElement);
    if (noteElement.textContent !== note) noteElement.textContent = note;
    // Cut short in its line; the whole of it is the blurb.
    setHelp(noteElement, note);
    const seatElement = element(`seat-${side}`, HTMLElement);
    seatElement.classList.toggle("to-move", toMove);
    seatElement.classList.toggle("thinking", toMove && controller.thinking);
    const walls = state.wallsLeft(side === "p1" ? 0 : 1);
    const wallsElement = element(`walls-${side}`, HTMLElement);
    wallsElement.innerHTML = `<b>${walls}</b> ${walls === 1 ? "wall" : "walls"} left`;
  }
}
